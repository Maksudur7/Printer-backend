import 'reflect-metadata';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

jest.mock('../../shared/prisma/prisma.service', () => ({
  PrismaService: class {},
}));
jest.mock('../../shared/storage/storage.service', () => ({
  StorageService: class {},
}));
jest.mock('../customer/customer.service', () => ({ CustomerService: class {} }));

import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TemplateStudioService } from './template-studio.service';
import { PrintGateway } from '../print-gateway/print.gateway';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { TemplatesController } = require('../templates/templates.controller');

const TEMPLATE: any = {
  id: 'tpl-1',
  slug: 'leave-application-bn',
  category: 'application',
  subcategory: 'leave',
  language: 'bn',
  title: 'ছুটির আবেদন',
  fields: [
    { key: 'full_name', label: 'নাম', type: 'text', required: true, placeholder: '' },
    { key: 'reason', label: 'কারণ', type: 'textarea', required: true, placeholder: '' },
    { key: 'phone', label: 'মোবাইল', type: 'tel', required: false, placeholder: '' },
  ],
  body: '<p>{{full_name}}</p><p>{{reason}}</p>',
  style: '',
  paper: 'A4',
  orientation: 'portrait',
  margins: { top: 20, right: 20, bottom: 20, left: 20 },
  font: 'Hind Siliguri',
  active: true,
  version: 3,
};

function makeHarness(opts: { template?: any } = {}) {
  const state: any = {
    order: null,
    job: null,
    ordersCreated: 0,
  };
  const prisma: any = {
    // Order path is fail-closed on config DB errors; a missing row
    // (null) means seed defaults, which is what this harness wants.
    config: { findFirst: jest.fn(async () => null) },
    kiosk: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.deviceId === 'kiosk-1' || where.id === 'kiosk-1'
          ? { id: 'k1', deviceId: 'kiosk-1' }
          : null,
      ),
    },
    template: {
      findFirst: jest.fn(async ({ where }: any) => {
        const tpl = opts.template === undefined ? TEMPLATE : opts.template;
        return tpl && tpl.slug === where.slug && tpl.active ? tpl : null;
      }),
    },
    order: {
      create: jest.fn(async ({ data }: any) => {
        state.ordersCreated++;
        state.order = { id: 'order-1', orderNumber: 11, ...data };
        return state.order;
      }),
      delete: jest.fn(async () => ({})),
      update: jest.fn(async ({ data }: any) => Object.assign(state.order, data)),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (
          state.order &&
          (!where.paymentStatus ||
            state.order.paymentStatus === where.paymentStatus) &&
          (!where.printStatus?.in ||
            where.printStatus.in.includes(state.order.printStatus))
        ) {
          Object.assign(state.order, data);
          return { count: 1 };
        }
        return { count: 0 };
      }),
      findUnique: jest.fn(async () => state.order),
    },
    templateJob: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (!state.job) return null;
        if (where.clientRequestId)
          return state.job.clientRequestId === where.clientRequestId
            ? { ...state.job, order: state.order }
            : null;
        if (where.token) return state.job.token === where.token ? state.job : null;
        if (where.orderId)
          return state.job.orderId === where.orderId ? state.job : null;
        return state.job.id === where.id
          ? { ...state.job, order: state.order, customer: null }
          : null;
      }),
      create: jest.fn(async ({ data }: any) => {
        state.job = { id: 'job-1', ...data };
        return state.job;
      }),
      update: jest.fn(async ({ data }: any) => Object.assign(state.job, data)),
      updateMany: jest.fn(async ({ where, data }: any) => {
        if (state.job && state.job.status === where.status) {
          Object.assign(state.job, data);
          return { count: 1 };
        }
        return { count: 0 };
      }),
    },
    customer: { update: jest.fn(async () => ({})) },
    reprintLog: { create: jest.fn(async () => ({})) },
  };
  const gateway: any = {
    dispatchTemplateRender: jest.fn(async () => true),
    dispatchIfPaid: jest.fn(async () => undefined),
  };
  const storage: any = {
    saveFile: jest.fn(async () => undefined),
    fileExists: jest.fn(() => true),
  };
  const service = new TemplateStudioService(
    prisma,
    gateway,
    { findOrCreate: jest.fn(async () => ({ id: 'cust-1' })) } as any,
    storage,
  );
  return { state, prisma, gateway, storage, service };
}

const dto = {
  kioskId: 'kiosk-1',
  slug: 'leave-application-bn',
  values: { full_name: 'রহিম', reason: 'অসুস্থতা', injected: '<script>x</script>' },
  copyCount: 2,
  isColor: false,
  clientRequestId: 'req-1',
};

describe('template-studio create job', () => {
  it('snapshots template, strips unknown values, server-prices, no render before payment', async () => {
    const { state, service, gateway } = makeHarness();
    const res: any = await service.createTemplateJob({ ...dto });
    expect(res.token).toMatch(/^TP-/);
    expect(res.orderId).toBe('order-1');
    expect(res.renderQueued).toBe(false);
    expect(gateway.dispatchTemplateRender).not.toHaveBeenCalled();
    expect(state.order.serviceType).toBe('TEMPLATE_STUDIO');
    expect(state.order.paymentStatus).toBe('PENDING');
    // GENERAL_TYPING rate 30/copy x2
    expect(res.totalAmount).toBe(60);
    expect(state.job.templateSnapshot.body).toBe(TEMPLATE.body);
    expect(state.job.templateSnapshot.version).toBe(3);
    expect(state.job.values).toEqual({
      full_name: 'রহিম',
      reason: 'অসুস্থতা',
      phone: '',
    });
    expect(state.job.status).toBe('PENDING');
    // Public job view leaks neither values nor snapshot.
    expect(res.job.values).toBeUndefined();
    expect(res.job.templateSnapshot).toBeUndefined();
  });

  it('idempotent retry returns existing job without a second order', async () => {
    const { state, service } = makeHarness();
    const first: any = await service.createTemplateJob({ ...dto });
    const second: any = await service.createTemplateJob({ ...dto });
    expect(second.duplicate).toBe(true);
    expect(second.jobId).toBe(first.jobId);
    expect(second.orderId).toBe(first.orderId);
    expect(state.ordersCreated).toBe(1);
  });

  it('rejects missing required values and inactive templates', async () => {
    const { service } = makeHarness();
    await expect(
      service.createTemplateJob({
        ...dto,
        clientRequestId: 'req-2',
        values: { full_name: 'রহিম' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const inactive = makeHarness({
      template: { ...TEMPLATE, active: false },
    });
    await expect(
      inactive.service.createTemplateJob({ ...dto }),
    ).rejects.toThrow(/পাওয়া যায়নি/);
  });

  it('triggerRender refuses unpaid orders', async () => {
    const { service } = makeHarness();
    const res: any = await service.createTemplateJob({ ...dto });
    await expect(service.triggerRender(res.jobId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('template-studio output upload', () => {
  const pdf = {
    buffer: Buffer.from('%PDF-1.4 fake'),
    originalname: 'out.pdf',
    mimetype: 'application/pdf',
  } as any;

  it('owning kiosk upload -> READY + print dispatch; duplicate is no-op', async () => {
    const { state, service, gateway } = makeHarness();
    const res: any = await service.createTemplateJob({ ...dto });
    state.order.paymentStatus = 'COMPLETED';
    const up: any = await service.uploadOutput(res.jobId, 'kiosk-1', pdf, 'output');
    expect(up.format).toBe('pdf');
    expect(state.job.status).toBe('READY');
    expect(gateway.dispatchIfPaid).toHaveBeenCalledTimes(1);
    const again: any = await service.uploadOutput(res.jobId, 'kiosk-1', pdf, 'output');
    expect(again.duplicate).toBe(true);
    expect(gateway.dispatchIfPaid).toHaveBeenCalledTimes(1);
  });

  it('other kiosk cannot upload; admin (no device) can', async () => {
    const { state, service } = makeHarness();
    const res: any = await service.createTemplateJob({ ...dto });
    await expect(
      service.uploadOutput(res.jobId, 'kiosk-2', pdf, 'output'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const up: any = await service.uploadOutput(res.jobId, undefined, pdf, 'output');
    expect(up.success).toBe(true);
    expect(state.job.status).toBe('READY');
  });

  it('HTML fallback is stored but fails honestly, never dispatched', async () => {
    const { state, service, gateway } = makeHarness();
    const res: any = await service.createTemplateJob({ ...dto });
    state.order.paymentStatus = 'COMPLETED';
    state.order.printStatus = 'QUEUED';
    const html = {
      buffer: Buffer.from('<!doctype html><html><body>x</body></html>'),
      originalname: 'out.html',
      mimetype: 'text/html',
    } as any;
    const up: any = await service.uploadOutput(res.jobId, 'kiosk-1', html, 'output');
    expect(up.format).toBe('html');
    expect(state.job.status).toBe('FAILED');
    expect(state.order.printStatus).toBe('FAILED');
    expect(gateway.dispatchIfPaid).not.toHaveBeenCalled();
  });
});

describe('gateway dispatchTemplateRender', () => {
  function makeGateway(opts: { paid?: boolean; online?: boolean } = {}) {
    const job: any = {
      id: 'job-1',
      token: 'TP-TEST-1',
      kioskId: 'kiosk-1',
      orderId: 'order-1',
      templateSlug: TEMPLATE.slug,
      templateSnapshot: { slug: TEMPLATE.slug, body: TEMPLATE.body },
      values: { full_name: 'রহিম' },
      copyCount: 1,
      isColor: false,
      paperSize: 'A4',
      orientation: 'portrait',
      status: 'PENDING',
      outputFilePath: null,
      customer: { phone: '01712345678' },
    };
    const order: any = {
      id: 'order-1',
      paymentStatus: opts.paid === false ? 'PENDING' : 'COMPLETED',
      printStatus: 'QUEUED',
    };
    const prisma: any = {
      templateJob: {
        findUnique: jest.fn(async () => job),
        updateMany: jest.fn(async ({ where, data }: any) => {
          if (job.status === where.status) {
            Object.assign(job, data);
            return { count: 1 };
          }
          return { count: 0 };
        }),
        update: jest.fn(async ({ data }: any) => Object.assign(job, data)),
      },
      order: {
        findUnique: jest.fn(async () => order),
        update: jest.fn(async ({ data }: any) => Object.assign(order, data)),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const gateway = new PrintGateway(prisma, undefined);
    const emitted: any[] = [];
    (gateway as any).server = {
      to: () => ({ emit: (event: string, payload: any) => emitted.push({ event, payload }) }),
    };
    if (opts.online !== false) {
      (gateway as any).kioskSockets.set('kiosk-1', 'socket-1');
    }
    return { job, order, gateway, emitted };
  }

  it('paid order emits render_template_job exactly once', async () => {
    const { job, gateway, emitted } = makeGateway();
    await expect(gateway.dispatchTemplateRender('job-1')).resolves.toBe(true);
    await expect(gateway.dispatchTemplateRender('job-1')).resolves.toBe(false);
    const renders = emitted.filter((e) => e.event === 'render_template_job');
    expect(renders).toHaveLength(1);
    expect(renders[0].payload.template.slug).toBe(TEMPLATE.slug);
    expect(renders[0].payload.values).toEqual({ full_name: 'রহিম' });
    expect(job.status).toBe('RENDERING');
  });

  it('unpaid order never emits; offline kiosk rolls claim back to PENDING', async () => {
    const unpaid = makeGateway({ paid: false });
    await expect(unpaid.gateway.dispatchTemplateRender('job-1')).resolves.toBe(false);
    expect(unpaid.emitted).toHaveLength(0);
    expect(unpaid.job.status).toBe('PENDING');

    const offline = makeGateway({ online: false });
    await expect(offline.gateway.dispatchTemplateRender('job-1')).resolves.toBe(false);
    expect(offline.job.status).toBe('PENDING');
  });

  it('template_rendered sets READY and dispatches print; failed does not downgrade READY', async () => {
    const { job, gateway } = makeGateway();
    job.status = 'RENDERING';
    const client: any = { data: { deviceId: 'kiosk-1' } };
    const dispatch = jest
      .spyOn(gateway, 'dispatchIfPaid')
      .mockResolvedValue(undefined);
    await gateway.handleTemplateRendered(
      {
        jobId: 'job-1',
        token: job.token,
        printFilePath: 'uploads/templates/output/job-1.pdf',
        format: 'pdf',
      },
      client,
    );
    expect(job.status).toBe('READY');
    expect(job.outputFilePath).toBe('uploads/templates/output/job-1.pdf');
    expect(dispatch).toHaveBeenCalledTimes(1);
    await gateway.handleTemplateRenderFailed(
      { jobId: 'job-1', error: 'late failure' },
      client,
    );
    expect(job.status).toBe('READY');
  });
});

describe('templates admin list view', () => {
  it('includeInactive without admin JWT is refused, with admin passes through', async () => {
    const service: any = {
      list: jest.fn(async (q: any) => q),
      categories: jest.fn(async (inc: boolean) => ({ inc })),
    };
    const controller = new TemplatesController(service);
    expect(() =>
      controller.list({}, undefined, undefined, undefined, undefined, '1', '24', 'true'),
    ).toThrow(ForbiddenException);
    expect(() =>
      controller.list({}, undefined, undefined, undefined, undefined, '1', '24', undefined, 'false'),
    ).toThrow(ForbiddenException);
    const adminReq = { user: { role: 'ADMIN', isApproved: true } };
    const q: any = await controller.list(
      adminReq, undefined, undefined, undefined, undefined, '1', '24', 'true', 'false',
    );
    expect(q.includeInactive).toBe(true);
    expect(q.active).toBe(false);
    const pub: any = await controller.list(
      {}, undefined, undefined, undefined, undefined, '1', '24',
    );
    expect(pub.includeInactive).toBeFalsy();
    expect(pub.active).toBeUndefined();
  });
});

describe('template-studio pricing by template type', () => {
  it('charges a design template at the admin design price, not the typing rate', async () => {
    const { service, state } = makeHarness({
      template: { ...TEMPLATE, category: 'design', subcategory: 'shop-signboard' },
    });
    const res: any = await service.createTemplateJob({ ...dto, copyCount: 1 });
    // Seed banner price 300, printed on A3 (x2).
    expect(res.totalAmount).toBe(600);
    expect(state.order.totalAmount).toBe(600);
  });
});
