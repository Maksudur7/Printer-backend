"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("./app.module");
const common_1 = require("@nestjs/common");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const helmet_1 = __importDefault(require("helmet"));
const client_ip_1 = require("./v1/common/client-ip");
const word_to_pdf_1 = require("./v1/modules/order/word-to-pdf");
if (process.env.VERCEL) {
    global.DOMMatrix = class {
    };
    global.ImageData = class {
    };
    global.Path2D = class {
    };
}
async function bootstrap() {
    const requiredEnvVars = ['JWT_SECRET', 'DATABASE_URL'];
    for (const envVar of requiredEnvVars) {
        if (!process.env[envVar]) {
            if (process.env.NODE_ENV === 'production') {
                throw new Error(`FATAL: ${envVar} environment variable is required`);
            }
            process.env[envVar] =
                envVar === 'JWT_SECRET'
                    ? 'dev-only-insecure-jwt-secret-change-me'
                    : 'postgresql://postgres:postgres@localhost:5432/smartprint_dev';
            console.warn(`⚠️ ${envVar} not set — using a LOCAL DEV default. ` +
                'Set it in .env (see .env.example) for real data.');
        }
    }
    if (process.env.NODE_ENV === 'production' &&
        (process.env.JWT_SECRET || '').length < 32) {
        throw new Error('FATAL: JWT_SECRET must be at least 32 characters in production');
    }
    if (process.env.NODE_ENV === 'production' && !process.env.STRIPE_WEBHOOK_SECRET) {
        console.warn('⚠️ STRIPE_WEBHOOK_SECRET not set — Stripe webhooks will fail');
    }
    const app = await core_1.NestFactory.create(app_module_1.AppModule, {
        rawBody: true,
    });
    if (process.env.NODE_ENV === 'production' && !(0, client_ip_1.trustProxySetting)(process.env.TRUST_PROXY)) {
        console.warn('⚠️ TRUST_PROXY not set: behind a proxy all customers share one rate limit (see .env.example)');
    }
    app.set('trust proxy', (0, client_ip_1.trustProxySetting)(process.env.TRUST_PROXY));
    app.use((req, res, next) => {
        if (/%00/.test(req.url)) {
            res.status(400).json({ statusCode: 400, code: 'BAD_REQUEST', message: 'Invalid address' });
            return;
        }
        next();
    });
    app.useBodyParser('json', { limit: '3mb' });
    app.use((0, helmet_1.default)());
    const allowedOrigins = [
        ...(process.env.FRONTEND_URL || 'http://localhost:3000')
            .split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
        ...(process.env.ALLOWED_ORIGINS || '')
            .split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean),
        ...(process.env.NODE_ENV === 'production'
            ? []
            : ['http://localhost:3000', 'http://127.0.0.1:3000']),
    ];
    app.enableCors({
        origin: (origin, callback) => {
            if (!origin ||
                allowedOrigins.indexOf(origin) !== -1 ||
                process.env.NODE_ENV !== 'production') {
                callback(null, true);
            }
            else {
                callback(new common_1.ForbiddenException('Not allowed by CORS'), false);
            }
        },
        methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
        credentials: true,
    });
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
    }));
    const uploadDir = path.join(process.cwd(), 'uploads');
    if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
    }
    if (process.env.ALLOW_PUBLIC_UPLOADS === 'true' && process.env.NODE_ENV !== 'production') {
        app.useStaticAssets(uploadDir, { prefix: '/uploads/' });
    }
    const port = process.env.PORT || 5000;
    if (!process.env.VERCEL) {
        await app.listen(port, '0.0.0.0');
        console.log(`🚀 Server running on http://localhost:${port}`);
        (0, word_to_pdf_1.warmUpWordConverter)();
    }
    else {
        await app.init();
        return app.getHttpAdapter().getInstance();
    }
}
if (!process.env.VERCEL) {
    void bootstrap();
}
let cachedServer;
exports.default = async (req, res) => {
    if (!cachedServer) {
        cachedServer = await bootstrap();
    }
    if (cachedServer) {
        cachedServer(req, res);
    }
};
//# sourceMappingURL=main.js.map