import 'dotenv/config';
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    
    if (!databaseUrl) {
      throw new Error('DATABASE_URL environment variable is not set or is empty');
    }

    // Log connection info WITHOUT credentials
    const parsed = new URL(databaseUrl);
    console.log(`✓ Database connected to host: ${parsed.host}, db: ${parsed.pathname.slice(1)}`);

    const adapter = new PrismaPg({
      connectionString: databaseUrl,
    });
    super({ adapter });
  }

  async onModuleInit() {
    try {
      await this.$connect();
    } catch (err) {
      // A DB outage must not take the whole API down with it: public
      // pricing (GET /v1/pricing) serves its defaults without the DB,
      // and the pg pool reconnects on later queries once the DB is back.
      // Previously this throw aborted Nest boot, so the frontend only
      // ever saw connection-refused and showed 'দাম জানা যাচ্ছে না'.
      console.error(
        '⚠️ Database unreachable at boot — API starting anyway; ' +
          'DB-backed endpoints will fail until it recovers:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
