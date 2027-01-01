import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import helmet from 'helmet';
import { trustProxySetting } from './v1/common/client-ip';
import { warmUpWordConverter } from './v1/modules/order/word-to-pdf';

// Polyfills for Vercel
if (process.env.VERCEL) {
  (global as any).DOMMatrix = class { };
  (global as any).ImageData = class { };
  (global as any).Path2D = class { };
}

async function bootstrap() {
  // ── Environment Validation ──────────────────────────────────────────
  const requiredEnvVars = ['JWT_SECRET', 'DATABASE_URL'];
  for (const envVar of requiredEnvVars) {
    if (!process.env[envVar]) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(`FATAL: ${envVar} environment variable is required`);
      }
      // Local dev out of the box: boot with clearly-marked dev defaults
      // so the frontend/pricing work before a real DB is wired up.
      // DB-backed endpoints fail per-request until DATABASE_URL is real.
      process.env[envVar] =
        envVar === 'JWT_SECRET'
          ? 'dev-only-insecure-jwt-secret-change-me'
          : 'postgresql://postgres:postgres@localhost:5432/smartprint_dev';
      console.warn(
        `⚠️ ${envVar} not set — using a LOCAL DEV default. ` +
          'Set it in .env (see .env.example) for real data.',
      );
    }
  }
  if (
    process.env.NODE_ENV === 'production' &&
    (process.env.JWT_SECRET || '').length < 32
  ) {
    throw new Error('FATAL: JWT_SECRET must be at least 32 characters in production');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.STRIPE_WEBHOOK_SECRET) {
    console.warn('⚠️ STRIPE_WEBHOOK_SECRET not set — Stripe webhooks will fail');
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true, // Required for Stripe webhook signature verification
  });

  // Rate limits are per customer only when the real IP is visible.
  if (process.env.NODE_ENV === 'production' && !trustProxySetting(process.env.TRUST_PROXY)) {
    console.warn('⚠️ TRUST_PROXY not set: behind a proxy all customers share one rate limit (see .env.example)');
  }
  app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));

  // PostgreSQL can not store a NUL character: refuse it at the door instead
  // of failing inside a query.
  app.use((req: { url: string }, res: { status(code: number): { json(body: unknown): void } }, next: () => void) => {
    if (/%00/.test(req.url)) {
      res.status(400).json({ statusCode: 400, code: 'BAD_REQUEST', message: 'Invalid address' });
      return;
    }
    next();
  });

  // JSON bodies up to 3MB: imported design templates carry their
  // (downscaled) artwork inline. Express's default is 100kb.
  app.useBodyParser('json', { limit: '3mb' });

  // ── Security Middleware ──────────────────────────────────────────────
  app.use(helmet());

  // CORS Enable with secured origin control including preview deployments
  const allowedOrigins = [
    ...(process.env.FRONTEND_URL || 'http://localhost:3000')
      .split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
    ...(process.env.ALLOWED_ORIGINS || '')
      .split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
    // Localhost origins are dev-only; never trusted in production.
    ...(process.env.NODE_ENV === 'production'
      ? []
      : ['http://localhost:3000', 'http://127.0.0.1:3000']),
  ];

  app.enableCors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.indexOf(origin) !== -1 ||
        // NOTE: no *.vercel.app wildcard — any stranger's Vercel app
        // would otherwise be a credentialed CORS origin. Preview URLs
        // must be listed explicitly in ALLOWED_ORIGINS.
        process.env.NODE_ENV !== 'production'
      ) {
        callback(null, true);
      } else {
        callback(new ForbiddenException('Not allowed by CORS'), false);
      }
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  }));

  // Static Assets
  const uploadDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  // Uploads are private customer files: served only via signed
  // /v1/files/download links (StorageService). Public static serving
  // is opt-in for local dev only.
  if (process.env.ALLOW_PUBLIC_UPLOADS === 'true' && process.env.NODE_ENV !== 'production') {
    app.useStaticAssets(uploadDir, { prefix: '/uploads/' });
  }

  const port = process.env.PORT || 5000;

  if (!process.env.VERCEL) {
    // 0.0.0.0 bypasses firewall issues for network access
    await app.listen(port, '0.0.0.0');
    console.log(`🚀 Server running on http://localhost:${port}`);
    warmUpWordConverter();
  } else {
    await app.init();
    return app.getHttpAdapter().getInstance();
  }
}

if (!process.env.VERCEL) {
  void bootstrap();
}

let cachedServer: any;
export default async (req: any, res: any) => {
  if (!cachedServer) {
    cachedServer = await bootstrap();
  }
  if (cachedServer) {
    cachedServer(req, res);
  }
};
