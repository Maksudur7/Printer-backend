import 'reflect-metadata';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
// ESM-only package; the schedule itself is not under test.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));
jest.mock('pdfkit', () => class {});

import * as jwt from 'jsonwebtoken';
import { OrderAccessGuard, orderKey, withOrderKey } from './order-access';
import { JwtAuthGuard } from './jwt-auth.guard';
import { KioskOrAdminGuard } from './kiosk-auth.guard';
import { sessionCookie, SESSION_COOKIE } from './session';
import { OrderController } from '../../modules/order/order.controller';
import { PaymentsController } from '../../modules/payments/payments.controller';
import { JobsController } from '../../modules/reports/reports.controller';
import { PhotoStudioController } from '../../modules/photo-studio/photo-studio.controller';
import { DesignStudioController } from '../../modules/design-studio/design-studio.controller';
import { DocumentStudioController } from '../../modules/document-studio/document-studio.controller';
import { TemplateStudioController } from '../../modules/template-studio/template-studio.controller';
import { BackupController } from '../../modules/maintenance/backup.controller';

const SECRET = 'phase3-test-secret-phase3-test-secret';
const admin = { id: 'u1', email: 'a@x.test', role: 'ADMIN', isApproved: true, tokenVersion: 0 };
const token = () => jwt.sign({ sub: 'u1', role: 'ADMIN', isApproved: true, tv: 0 }, SECRET);

const db: any = {
  user: { findUnique: jest.fn(async () => admin) },
  order: { findUnique: jest.fn(async () => ({ kioskId: 'SHOP-1' })) },
  kiosk: { findUnique: jest.fn(async () => ({ id: 'k1', deviceId: 'SHOP-1', apiSecret: 'shop-secret' })) },
  photoJob: { findUnique: jest.fn(async () => ({ orderId: 'o1', kioskId: 'SHOP-1' })) },
  designJob: { findUnique: jest.fn(async () => null) },
  documentJob: { findUnique: jest.fn(async () => null) },
  templateJob: { findUnique: jest.fn(async () => null) },
};

const context = (req: any, res: any = { append: jest.fn() }) => ({
  switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  getHandler: () => null,
  getClass: () => null,
}) as any;
const request = (over: any = {}) => ({ method: 'GET', headers: {}, params: {}, body: {}, ...over });

beforeAll(() => { process.env.JWT_SECRET = SECRET; });

describe('H4: a job or order needs its key', () => {
  const guard = new OrderAccessGuard(db);
  const run = (req: any) => guard.canActivate(context(req));
  const refused = async (req: any) =>
    expect((await run(req).catch((e) => e)).getStatus()).toBe(401);

  it('refuses a caller who only knows the id', async () => {
    await refused(request({ params: { id: 'o1' } }));
    await refused(request({ params: { orderId: 'o1' } }));
    await refused(request({ params: { jobId: 'j1' } }));
    await refused(request({ method: 'POST', body: { orderId: 'o1' } }));
  });

  it('refuses the key of another order', async () => {
    await refused(request({ params: { id: 'o1' }, headers: { 'x-order-key': orderKey('o2') } }));
  });

  it('accepts the right key, for the order or a job of it', async () => {
    const headers = { 'x-order-key': orderKey('o1') };
    await expect(run(request({ params: { id: 'o1' }, headers }))).resolves.toBe(true);
    await expect(run(request({ params: { jobId: 'j1' }, headers }))).resolves.toBe(true);
    await expect(run(request({ method: 'POST', body: { orderId: 'o1' }, headers }))).resolves.toBe(true);
  });

  it('accepts a signed-in admin or the shop that owns it', async () => {
    await expect(run(request({ params: { id: 'o1' },
      headers: { authorization: `Bearer ${token()}` } }))).resolves.toBe(true);
    await expect(run(request({ params: { id: 'o1' },
      headers: { 'x-kiosk-secret': 'shop-secret' } }))).resolves.toBe(true);
    await refused(request({ params: { id: 'o1' }, headers: { 'x-kiosk-secret': 'wrong' } }));
  });

  it('hands the key out with a new order only', () => {
    expect(withOrderKey({ orderId: 'o1' })).toEqual({ orderId: 'o1', accessKey: orderKey('o1') });
    expect(withOrderKey({ success: true })).toEqual({ success: true });
  });

  it('is on every route that reads or changes an order or job by id', () => {
    const routes: [any, string][] = [
      [OrderController, 'findOne'],
      [JobsController, 'queue'],
      [PaymentsController, 'initiatePayment'],
      [PaymentsController, 'initPayment'],
      [PaymentsController, 'cashIntent'],
      [PhotoStudioController, 'getJobById'],
      [PhotoStudioController, 'updateSettings'],
      [DesignStudioController, 'getById'],
      [DocumentStudioController, 'getById'],
      [TemplateStudioController, 'getById'],
    ];
    for (const [controller, method] of routes) {
      const handler = controller.prototype[method];
      expect(handler).toBeDefined();
      expect([controller.name, method,
        Reflect.getMetadata('__guards__', handler)?.includes(OrderAccessGuard)])
        .toEqual([controller.name, method, true]);
    }
  });
});

describe('M9: admin sign-in by HttpOnly cookie', () => {
  const cookie = () => ({ cookie: `other=1; ${SESSION_COOKIE}=${token()}` });
  const guard = new JwtAuthGuard(undefined, db);

  it('sets a cookie scripts cannot read', () => {
    const plain = sessionCookie(request(), 'abc');
    expect(plain).toContain(`${SESSION_COOKIE}=abc`);
    expect(plain).toMatch(/HttpOnly/);
    expect(plain).toMatch(/SameSite=Lax/);
    expect(plain).not.toMatch(/Secure/);
    expect(sessionCookie(request({ headers: { 'x-forwarded-proto': 'https' } }), 'abc'))
      .toMatch(/Secure/);
  });

  it('accepts the cookie for reading', async () => {
    await expect(guard.canActivate(context(request({ headers: cookie() })))).resolves.toBe(true);
  });

  it('refuses a cookie change without the app header (CSRF)', async () => {
    for (const g of [guard, new KioskOrAdminGuard(db)]) {
      const err = await g.canActivate(context(request({ method: 'POST', headers: cookie() })))
        .catch((e) => e);
      expect(err.getStatus()).toBe(403);
      await expect(g.canActivate(context(request({ method: 'POST',
        headers: { ...cookie(), 'x-requested-with': 'smartprint' } })))).resolves.toBe(true);
    }
  });

  it('clears a cookie that no longer works', async () => {
    const res = { append: jest.fn() };
    await guard.canActivate(context(request({
      headers: { cookie: `${SESSION_COOKIE}=rubbish` } }), res)).catch(() => null);
    expect(res.append).toHaveBeenCalledWith('Set-Cookie', expect.stringContaining('Max-Age=0'));
  });

  it('a logged-out token stops working at the shop desk too', async () => {
    db.user.findUnique.mockResolvedValueOnce({ ...admin, tokenVersion: 1 });
    await expect(new KioskOrAdminGuard(db).canActivate(context(request({
      headers: { authorization: `Bearer ${token()}` } })))).rejects.toBeDefined();
  });
});

describe('H5: backups are for the super admin', () => {
  it('requires SUPER_ADMIN on every backup route', () => {
    expect(Reflect.getMetadata('roles', BackupController)).toEqual(['SUPER_ADMIN']);
  });

  it('records listing and downloading', async () => {
    const audit = { log: jest.fn() };
    const service: any = { getBackupStats: jest.fn(async () => ({})), getBackupFilePath: () => 'f' };
    const controller = new BackupController(service, audit as any);
    const req = { user: { sub: 'u1', role: 'SUPER_ADMIN' } };
    await controller.getStats(req);
    await controller.downloadBackup('f.json.gz', { download: jest.fn() } as any, req);
    expect(audit.log.mock.calls.map((c) => c[0].action))
      .toEqual(['admin.backup.list', 'admin.backup.download']);
  });
});
