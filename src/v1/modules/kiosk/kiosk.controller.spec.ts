import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { KioskController } from './kiosk.controller';
import { KioskService } from './kiosk.service';

describe('KioskController', () => {
  let controller: KioskController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [KioskController],
      providers: [{ provide: KioskService, useValue: {} }, { provide: PrismaService, useValue: {} }],
    }).compile();

    controller = module.get<KioskController>(KioskController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
