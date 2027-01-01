jest.mock('../../shared/prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../photo-studio/photo-studio.service', () => ({ PhotoStudioService: class {} }));
jest.mock('../design-studio/design-studio.service', () => ({ DesignStudioService: class {} }));
jest.mock('../document-studio/document-studio.service', () => ({ DocumentStudioService: class {} }));
jest.mock('../template-studio/template-studio.service', () => ({ TemplateStudioService: class {} }));
jest.mock('../customer/customer.service', () => ({ CustomerService: class {} }));
jest.mock('./otp.service', () => ({ OtpService: class {} }));

import { JobSearchService } from './job-search.service';

const templateJob = {
  id: 'j1',
  token: 'TP-20261226-ABCD2345',
  templateTitle: 'Visiting card',
  templateSnapshot: { category: 'design', body: '<p>private layout</p>' },
  values: { name: 'private' },
  outputFilePath: 'templates/j1.pdf',
  status: 'COMPLETED',
  customer: { id: 'c1', name: 'A', phone: '01712345678' },
  order: null,
};

const service = () =>
  new JobSearchService(
    { templateJob: { findUnique: jest.fn().mockResolvedValue({ ...templateJob }) } } as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );

describe('token search for a template order', () => {
  it('says whether it is a design or a document, and nothing private', async () => {
    const res: any = await service().search(templateJob.token);

    expect(res.type).toBe('template');
    expect(res.job.templateCategory).toBe('design');
    expect(res.job.templateTitle).toBe('Visiting card');
    for (const key of ['templateSnapshot', 'values', 'outputFilePath', 'customer']) {
      expect(res.job).not.toHaveProperty(key);
    }
  });
});
