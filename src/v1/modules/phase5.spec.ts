jest.mock('../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));
jest.mock('pdfkit', () => class {});

import { TemplatesService } from './templates/templates.service';
import { PrintGateway } from './print-gateway/print.gateway';

describe('L1: imported templates start as drafts', () => {
  const item = (slug: string, extra: Record<string, unknown> = {}) => ({
    slug,
    category: 'application',
    subcategory: 'leave',
    title: 'Leave application',
    body: '<p>Dear sir, I request a day of leave.</p>',
    fields: [{ key: 'full_name', label: 'Name', type: 'text' }],
    ...extra,
  });

  const run = async (
    existing: { slug: string; active: boolean }[],
    items: Record<string, unknown>[],
  ) => {
    const writes: any[] = [];
    const prisma = {
      template: {
        findMany: jest.fn().mockResolvedValue(existing),
        upsert: jest.fn((args: any) => {
          writes.push(args);
          return Promise.resolve({});
        }),
      },
      $transaction: (ops: Promise<unknown>[]) => Promise.all(ops),
    };
    const result = await new TemplatesService(prisma as any).importMany(items);
    return { result, writes };
  };

  it('hides a new template even when the file says it is active', async () => {
    const { result, writes } = await run(
      [],
      [item('new-one', { active: true })],
    );
    expect(result).toMatchObject({ created: 1, updated: 0 });
    expect(writes[0].create.active).toBe(false);
  });

  it('keeps an already published template visible', async () => {
    const { writes } = await run(
      [{ slug: 'live', active: true }],
      [item('live')],
    );
    expect(writes[0].update.active).toBe(true);
  });

  it('does not publish an existing draft', async () => {
    const { writes } = await run(
      [{ slug: 'draft', active: false }],
      [item('draft', { active: true })],
    );
    expect(writes[0].update.active).toBe(false);
  });

  it('can still hide a published template', async () => {
    const { writes } = await run(
      [{ slug: 'live', active: true }],
      [item('live', { active: false })],
    );
    expect(writes[0].update.active).toBe(false);
  });
});

describe('L8: a printed order stops showing as "being made"', () => {
  // Each case uses its own order: a repeated event is dropped as a duplicate.
  let orderId = '';
  let orders = 0;

  const run = async (status: string) => {
    orderId = `order-${++orders}`;
    const delegate = () => ({
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    });
    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue({
          kioskId: 'SHOP-1',
          paymentStatus: 'COMPLETED',
          printStatus: 'QUEUED',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      printJob: delegate(),
      photoJob: delegate(),
      designJob: delegate(),
      documentJob: delegate(),
      templateJob: delegate(),
    };
    const gateway: any = new PrintGateway(prisma as any, undefined);
    gateway.server = { to: () => ({ emit: jest.fn() }) };
    await gateway.handlePrintStatus(
      { orderId, status, deviceId: 'SHOP-1' },
      { data: { deviceId: 'SHOP-1' } },
    );
    return prisma;
  };

  it.each(['photoJob', 'designJob', 'documentJob'] as const)(
    'marks the %s completed when the order prints',
    async (model) => {
      const prisma = await run('COMPLETED');
      expect(prisma[model].updateMany).toHaveBeenCalledWith({
        where: { orderId, status: { notIn: expect.any(Array) } },
        data: { status: 'COMPLETED' },
      });
    },
  );

  it('leaves a rejected or unreviewed photo alone', async () => {
    const prisma = await run('COMPLETED');
    expect(
      prisma.photoJob.updateMany.mock.calls[0][0].where.status.notIn,
    ).toEqual(['NEEDS_REVIEW', 'REJECTED', 'COMPLETED']);
  });

  it('changes no job while the order is only printing', async () => {
    const prisma = await run('PRINTING');
    expect(prisma.photoJob.updateMany).not.toHaveBeenCalled();
    expect(prisma.designJob.updateMany).not.toHaveBeenCalled();
    expect(prisma.documentJob.updateMany).not.toHaveBeenCalled();
  });
});
