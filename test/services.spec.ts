import { Test, TestingModule } from '@nestjs/testing';
import { CustomerService } from '../src/v1/modules/customer/customer.service';
import { PhotoStudioService } from '../src/v1/modules/photo-studio/photo-studio.service';
import { DesignStudioService } from '../src/v1/modules/design-studio/design-studio.service';
import { DocumentStudioService } from '../src/v1/modules/document-studio/document-studio.service';
import { JobSearchService } from '../src/v1/modules/job-search/job-search.service';
import { PrismaService } from '../src/v1/shared/prisma/prisma.service';
import { PrintGateway } from '../src/v1/modules/print-gateway/print.gateway';

describe('All Plan-02 Services Initialization & Wiring Test', () => {
  let customerService: CustomerService;
  let photoStudioService: PhotoStudioService;
  let designStudioService: DesignStudioService;
  let documentStudioService: DocumentStudioService;
  let jobSearchService: JobSearchService;

  const mockPrisma = {
    customer: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    photoJob: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    designJob: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    documentJob: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    order: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    reprintLog: {
      create: jest.fn(),
    },
    kiosk: {
      findUnique: jest.fn().mockResolvedValue({ id: 'kiosk-uuid', deviceId: 'kiosk-01' }),
    },
  };

  const mockPrintGateway = {
    emitToKiosk: jest.fn().mockReturnValue(true),
    server: {
      to: jest.fn().mockReturnValue({ emit: jest.fn() }),
      emit: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomerService,
        PhotoStudioService,
        DesignStudioService,
        DocumentStudioService,
        JobSearchService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PrintGateway, useValue: mockPrintGateway },
      ],
    }).compile();

    customerService = module.get<CustomerService>(CustomerService);
    photoStudioService = module.get<PhotoStudioService>(PhotoStudioService);
    designStudioService = module.get<DesignStudioService>(DesignStudioService);
    documentStudioService = module.get<DocumentStudioService>(DocumentStudioService);
    jobSearchService = module.get<JobSearchService>(JobSearchService);
  });

  it('should have all 5 services properly defined and injected', () => {
    expect(customerService).toBeDefined();
    expect(photoStudioService).toBeDefined();
    expect(designStudioService).toBeDefined();
    expect(documentStudioService).toBeDefined();
    expect(jobSearchService).toBeDefined();
  });

  describe('DesignStudio Templates', () => {
    it('should return pre-configured production templates', async () => {
      const templates = await designStudioService.getTemplates();
      expect(Array.isArray(templates)).toBe(true);
      expect(templates.length).toBeGreaterThan(0);
      expect(templates[0]).toHaveProperty('id');
      expect(templates[0]).toHaveProperty('fields');
    });
  });

  describe('DocumentStudio Types', () => {
    it('should return supported document service categories', async () => {
      const types = await documentStudioService.getTypes();
      expect(Array.isArray(types)).toBe(true);
      expect(types.length).toBeGreaterThan(0);
      expect(types.find((t) => t.type === 'CV_RESUME')).toBeDefined();
    });
  });

  describe('JobSearch Query Classification', () => {
    it('should route token PH to photo search', async () => {
      mockPrisma.photoJob.findUnique.mockResolvedValueOnce({
        id: 'job-1',
        token: 'PH-20261119-8K7M',
        customer: { id: 'c1', name: 'Alim', phone: '01712345678' },
        order: { id: 'o1' },
      });

      const result: any = await jobSearchService.search('PH-20261119-8K7M');
      expect(result.type).toBe('photo');
      expect(result.token).toBe('PH-20261119-8K7M');
      expect(result.customer.maskedPhone).toBe('017****5678');
    });

    it('should route 11-digit phone to customer search', async () => {
      mockPrisma.customer.findUnique.mockResolvedValueOnce({
        id: 'c1',
        name: 'Rahim',
        phone: '01812345678',
        photoJobs: [],
        designJobs: [],
        documentJobs: [],
        orders: [],
      });

      const result = await jobSearchService.search('01812345678');
      expect(result.type).toBe('customer');
      expect(result.customer.maskedPhone).toBe('018****5678');
    });
  });
});
