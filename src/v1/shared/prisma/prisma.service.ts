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
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
