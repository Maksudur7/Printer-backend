import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './v1/shared/prisma/prisma.service';

describe('AppController', () => {
  let appController: AppController;
  const prisma = { $queryRawUnsafe: jest.fn() };

  beforeEach(async () => {
    prisma.$queryRawUnsafe.mockReset();
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('root returns the service greeting', () => {
    expect(appController.getHello()).toBe(new AppService().getHello());
  });

  it('health reports ok when the database answers', async () => {
    prisma.$queryRawUnsafe.mockResolvedValue([{ 1: 1 }]);
    const res = { status: jest.fn() } as any;
    const body = await appController.healthCheck(res);
    expect(body.status).toBe('ok');
    expect(res.status).not.toHaveBeenCalled();
  });

  it('health returns 503 when the database is down', async () => {
    prisma.$queryRawUnsafe.mockRejectedValue(new Error('down'));
    const res = { status: jest.fn() } as any;
    const body = await appController.healthCheck(res);
    expect(body.status).toBe('error');
    expect(res.status).toHaveBeenCalledWith(503);
  });
});
