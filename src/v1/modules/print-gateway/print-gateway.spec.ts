// Prisma client is generated at deploy time; stub it for unit tests.
jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import { PrintGateway } from './print.gateway';

function makeGateway() {
  const prisma: any = {
    order: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'o1', kioskId: 'K-OTHER', paymentStatus: 'COMPLETED',
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    photoJob: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'j1', kioskId: 'K-OTHER', status: 'READY',
      }),
      update: jest.fn().mockResolvedValue({}),
    },
    printJob: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const gw: any = new PrintGateway(prisma, undefined);
  gw.server = { to: jest.fn(() => ({ emit: jest.fn() })), emit: jest.fn() };
  return { gw, prisma };
}

describe('print gateway ownership (audit regressions)', () => {
  it('print_completed from another kiosk completes nothing', async () => {
    const { gw, prisma } = makeGateway();
    const client: any = { data: { deviceId: 'K-MINE' } };
    await gw.handlePrintCompleted(
      { orderId: 'o1', jobId: 'j1', serviceType: 'PHOTO_STUDIO', token: 'PH-20260101-ABCD' },
      client,
    );
    expect(prisma.order.update).not.toHaveBeenCalled();
    expect(prisma.photoJob.update).not.toHaveBeenCalled();
    expect(gw.server.emit).not.toHaveBeenCalled();
  });

  it('sync_job with unknown type is not ACKed as success', async () => {
    const { gw } = makeGateway();
    const client: any = { data: { deviceId: 'K1' }, emit: jest.fn() };
    await gw.handleSyncJob(
      { id: 'x', token: 'ZZ-1', type: 'mystery' }, client,
    );
    expect(client.emit).toHaveBeenCalledWith(
      'sync_job_ack', expect.objectContaining({ success: false }));
  });
});

describe('kiosk socket auth (register race regression)', () => {
  const connect = async (auth: any, kiosk: any) => {
    const { gw, prisma } = makeGateway();
    prisma.kiosk = {
      findUnique: jest.fn(
        () => new Promise((r) => setTimeout(() => r(kiosk), 20)),
      ),
    };
    let middleware: any;
    gw.afterInit({ use: (fn: any) => (middleware = fn) });
    const client: any = { id: 's1', data: {}, handshake: { auth, headers: {}, query: {} } };
    // socket.io delivers no event from this client until next() runs.
    const error: any = await new Promise((r) => middleware(client, r));
    return { client, error };
  };

  it('has set deviceId by the time the connection is accepted', async () => {
    const { client, error } = await connect(
      { deviceId: 'K-MINE', token: 'secret' }, { apiSecret: 'secret' });
    expect(error).toBeUndefined();
    expect(client.data.deviceId).toBe('K-MINE');
  });

  it('rejects a wrong token without accepting the connection', async () => {
    const { client, error } = await connect(
      { deviceId: 'K-MINE', token: 'nope' }, { apiSecret: 'secret' });
    expect(error.message).toBe('invalid kiosk token');
    expect(client.data.deviceId).toBeUndefined();
  });
});
