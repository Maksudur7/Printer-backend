import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
import { JwtAuthGuard } from '../../shared/guards/jwt-auth.guard';
import { RolesGuard } from '../../shared/guards/roles.guard';
import { SuitsController } from './suits.controller';
import { SuitsService } from './suits.service';

// The real routes and upload parsing, with the database and storage in memory.
describe('suit endpoints', () => {
  let app: INestApplication;
  const rows: any[] = [];
  const files = new Map<string, Buffer>();
  const prisma = {
    suitAsset: {
      findMany: async ({ where }: any) =>
        rows.filter((r) => where.active === undefined || r.active === where.active)
          .map(({ id, name, active }) => ({ id, name, active })),
      findUnique: async ({ where }: any) => rows.find((r) => r.id === where.id) ?? null,
      create: async ({ data }: any) => {
        rows.push({ active: true, ...data });
        return { id: data.id, name: data.name, active: true };
      },
      update: async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id), data),
      delete: async ({ where }: any) => rows.splice(rows.findIndex((r) => r.id === where.id), 1),
    },
  };
  const storage = {
    saveFile: async (key: string, data: Buffer) => { files.set(key, data); return key; },
    readFile: async (key: string) => files.get(key),
  };

  const png = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.writeUInt32BE(1000, 16);
  png.writeUInt32BE(1000, 20);
  png[25] = 6;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SuitsController],
      providers: [
        SuitsService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storage },
      ],
    })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard).useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(() => app.close());

  it('uploads, lists, serves with the neck, hides and deletes', async () => {
    const http = app.getHttpServer();
    const created = await request(http).post('/v1/suits')
      .field('name', 'Navy').field('neck', '[[400,300],[500,420],[600,300]]')
      .attach('file', png, 'suit.png').expect(201);
    const { id } = created.body;

    expect((await request(http).get('/v1/suits').expect(200)).body).toHaveLength(1);
    const image = await request(http).get(`/v1/suits/${id}/image`).expect(200);
    expect(image.headers['x-suit-neck']).toBe('400,300 500,420 600,300');
    expect(image.headers['content-type']).toBe('image/png');
    // The web app is on another origin.
    expect(image.headers['cross-origin-resource-policy']).toBe('cross-origin');

    await request(http).patch(`/v1/suits/${id}`).send({ active: false }).expect(200);
    expect((await request(http).get('/v1/suits')).body).toHaveLength(0);
    expect((await request(http).get('/v1/suits/admin/all')).body).toHaveLength(1);

    await request(http).delete(`/v1/suits/${id}`).expect(200);
    await request(http).get(`/v1/suits/${id}/image`).expect(404);
    await request(http).get('/v1/suits/not-an-id/image').expect(400);
  });
});
