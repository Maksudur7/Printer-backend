jest.mock('@prisma/client', () => ({
  PrismaClient: class {},
  KioskStatus: {},
  PaperType: { GLOSSY: 'GLOSSY', MATTE: 'MATTE' },
}));
jest.mock('@prisma/adapter-pg', () => ({ PrismaPg: class {} }));

import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { AuthService } from '../modules/auth/auth.service';
import { verifyTokenIdentity, jwtSecret } from '../shared/guards/jwt-auth.guard';
import {
  AuditService,
  deriveAuditAction,
  sanitizeAuditDetails,
} from './audit.service';
import {
  clearSocketDedupeMemoryStore,
  isDuplicateSocketEvent,
  socketEventKey,
} from './socket-dedupe';
import { summarizeDayEnd } from '../modules/reports/reports.util';

function userStore() {
  const users = new Map<string, any>();
  const prisma: any = {
    user: {
      findUnique: jest.fn(async ({ where }: any) => {
        if (where.id) return users.get(where.id) ?? null;
        return [...users.values()].find((u) => u.email === where.email) ?? null;
      }),
      findFirst: jest.fn(async ({ where }: any) =>
        [...users.values()].find(
          (u) => u.passwordResetTokenHash === where.passwordResetTokenHash,
        ) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const u = { id: `u${users.size + 1}`, tokenVersion: 0, ...data };
        users.set(u.id, u);
        return u;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const u = users.get(where.id);
        for (const [k, v] of Object.entries(data)) {
          u[k] =
            v && typeof v === 'object' && 'increment' in (v as any)
              ? (u[k] ?? 0) + (v as any).increment
              : v;
        }
        return u;
      }),
      count: jest.fn(async ({ where }: any) =>
        [...users.values()].filter((u) => u.role === where.role).length),
      delete: jest.fn(async ({ where }: any) => users.delete(where.id)),
    },
  };
  return { prisma, users };
}

async function seedAdmin(prisma: any, users: Map<string, any>) {
  const u = {
    id: 'admin1',
    email: 'admin@shop.local',
    password: await bcrypt.hash('old-password-1', 10),
    name: 'Admin',
    role: 'ADMIN',
    isApproved: true,
    tokenVersion: 0,
    passwordResetTokenHash: null,
    passwordResetExpiresAt: null,
  };
  users.set(u.id, u);
  return u;
}

describe('gap wave-2: JWT revocation', () => {
  it('logout revokes the issued token immediately', async () => {
    const { prisma, users } = userStore();
    await seedAdmin(prisma, users);
    const svc = new AuthService(prisma);
    const { token } = await svc.login({
      email: 'admin@shop.local',
      password: 'old-password-1',
    } as any);
    const decoded: any = jwt.verify(token, jwtSecret());
    expect(decoded.tv).toBe(0);
    expect(await verifyTokenIdentity(prisma, decoded)).toBeTruthy();

    await svc.logout({ sub: 'admin1', email: 'admin@shop.local', role: 'ADMIN' });
    expect(await verifyTokenIdentity(prisma, decoded)).toBeNull();
  });

  it('demote / un-approve revokes tokens and DB role wins', async () => {
    const { prisma, users } = userStore();
    await seedAdmin(prisma, users);
    const svc = new AuthService(prisma);
    const { token } = await svc.login({
      email: 'admin@shop.local',
      password: 'old-password-1',
    } as any);
    const decoded: any = jwt.verify(token, jwtSecret());

    await svc.updateUser('admin1', { role: 'OPERATOR' }, 'super1');
    expect(await verifyTokenIdentity(prisma, decoded)).toBeNull();

    // Fresh login carries the new role; a stale ADMIN claim in an old
    // token shape is overridden by the DB row.
    const fresh = await svc.login({
      email: 'admin@shop.local',
      password: 'old-password-1',
    } as any);
    const freshDecoded: any = jwt.verify(fresh.token, jwtSecret());
    const identity = await verifyTokenIdentity(prisma, {
      ...freshDecoded,
      role: 'SUPER_ADMIN',
    });
    expect(identity.role).toBe('OPERATOR');
  });

  it('deleted admin token is dead', async () => {
    const { prisma, users } = userStore();
    await seedAdmin(prisma, users);
    const svc = new AuthService(prisma);
    const { token } = await svc.login({
      email: 'admin@shop.local',
      password: 'old-password-1',
    } as any);
    users.delete('admin1');
    expect(
      await verifyTokenIdentity(prisma, jwt.verify(token, jwtSecret())),
    ).toBeNull();
  });

  it('change password revokes other sessions, returns fresh token', async () => {
    const { prisma, users } = userStore();
    await seedAdmin(prisma, users);
    const svc = new AuthService(prisma);
    const first = await svc.login({
      email: 'admin@shop.local',
      password: 'old-password-1',
    } as any);
    const changed: any = await svc.changePassword(
      { sub: 'admin1' },
      'old-password-1',
      'new-password-2',
    );
    expect(
      await verifyTokenIdentity(prisma, jwt.verify(first.token, jwtSecret())),
    ).toBeNull();
    expect(
      await verifyTokenIdentity(prisma, jwt.verify(changed.token, jwtSecret())),
    ).toBeTruthy();
    await expect(
      svc.login({ email: 'admin@shop.local', password: 'old-password-1' } as any),
    ).rejects.toThrow('Invalid email or password');
  });

  it('reset link is one-time, hashed at rest, revokes sessions', async () => {
    const { prisma, users } = userStore();
    const admin = await seedAdmin(prisma, users);
    const svc = new AuthService(prisma);
    const { resetToken } = await svc.issueResetLink(
      { sub: 'super1', role: 'SUPER_ADMIN' },
      'admin1',
    );
    expect(admin.passwordResetTokenHash).not.toContain(resetToken);
    expect(admin.passwordResetTokenHash).toHaveLength(64);

    await svc.resetPassword(resetToken, 'reset-password-3');
    await expect(svc.resetPassword(resetToken, 'again-password-4'))
      .rejects.toThrow('invalid or already used');
    const login = await svc.login({
      email: 'admin@shop.local',
      password: 'reset-password-3',
    } as any);
    expect(login.token).toBeTruthy();
  });

  it('forgot password never reveals whether the account exists', async () => {
    const { prisma, users } = userStore();
    await seedAdmin(prisma, users);
    const svc = new AuthService(prisma);
    const known: any = await svc.forgotPassword('admin@shop.local');
    const unknown: any = await svc.forgotPassword('nobody@shop.local');
    expect(known.message).toBe(unknown.message);
    expect(known.resetToken).toBeUndefined();
  });

  it('forgot password says when no mail can be sent at all', async () => {
    const { prisma, users } = userStore();
    await seedAdmin(prisma, users);
    const svc = new AuthService(prisma);
    const before = process.env.PASSWORD_RESET_WEBHOOK_URL;
    delete process.env.PASSWORD_RESET_WEBHOOK_URL;
    try {
      const known: any = await svc.forgotPassword('admin@shop.local');
      const unknown: any = await svc.forgotPassword('nobody@shop.local');
      expect(known.emailEnabled).toBe(false);
      expect(unknown).toEqual(known);
    } finally {
      if (before !== undefined) process.env.PASSWORD_RESET_WEBHOOK_URL = before;
    }
  });
});

describe('gap wave-2: admin audit log', () => {
  it('sanitizes secrets and bulk bodies, keeps price/lock values', () => {
    const out: any = sanitizeAuditDetails({
      bwPrice: 3,
      shopLocked: true,
      password: 'hunter2',
      apiSecret: 'x',
      body: '<html>huge</html>',
      nested: { commissionRate: 12.5, token: 'abc' },
    });
    expect(out.bwPrice).toBe(3);
    expect(out.shopLocked).toBe(true);
    expect(out.password).toBe('[redacted]');
    expect(out.apiSecret).toBe('[redacted]');
    expect(out.body).toContain('chars');
    expect(out.nested.commissionRate).toBe(12.5);
    expect(out.nested.token).toBe('[redacted]');
  });

  it('derives readable actions', () => {
    expect(deriveAuditAction('PATCH', '/v1/config')).toBe('config.update');
    expect(deriveAuditAction('POST', '/v1/auth/logout')).toBe('auth.logout');
    expect(
      deriveAuditAction('PATCH', '/v1/kiosks/admin/commission/K1'),
    ).toBe('kiosks.admin.commission.update');
  });

  it('writes rows and lists with filter', async () => {
    const rows: any[] = [];
    const prisma: any = {
      adminAuditLog: {
        create: jest.fn(async ({ data }: any) => rows.push(data)),
        count: jest.fn(async () => rows.length),
        findMany: jest.fn(async () => rows),
      },
    };
    const audit = new AuditService(prisma);
    await audit.log({
      actorId: 'a1',
      actorEmail: 'a@shop.local',
      actorRole: 'SUPER_ADMIN',
      action: 'config.update',
      details: { bwPrice: 3, password: 'x' },
    });
    expect(rows[0].details.password).toBe('[redacted]');
    const listed = await audit.list({ action: 'config' });
    expect(listed.total).toBe(1);
  });

  it('audit write failure never breaks admin work', async () => {
    const prisma: any = {
      adminAuditLog: {
        create: jest.fn(async () => {
          throw new Error('table missing');
        }),
      },
    };
    await expect(
      new AuditService(prisma).log({ action: 'config.update' }),
    ).resolves.toBeUndefined();
  });
});

describe('gap wave-2: socket dedupe', () => {
  beforeEach(() => clearSocketDedupeMemoryStore());

  it('same key + same payload is a duplicate; changed payload is not', async () => {
    const data = {
      orderId: 'o1',
      status: 'COMPLETED',
      idempotencyKey: 'print_completed:abc123',
    };
    expect(await isDuplicateSocketEvent(null, 'K1', 'print_completed', data))
      .toBe(false);
    expect(await isDuplicateSocketEvent(null, 'K1', 'print_completed', data))
      .toBe(true);
    // Re-render with a new file path under the same key: process it.
    const rendered = { jobId: 'j1', printFilePath: 'a.pdf', idempotencyKey: 'design_rendered:x1' };
    expect(await isDuplicateSocketEvent(null, 'K1', 'design_rendered', rendered))
      .toBe(false);
    expect(
      await isDuplicateSocketEvent(null, 'K1', 'design_rendered', {
        ...rendered,
        printFilePath: 'b.pdf',
      }),
    ).toBe(false);
    expect(
      await isDuplicateSocketEvent(null, 'K1', 'design_rendered', {
        ...rendered,
        printFilePath: 'b.pdf',
      }),
    ).toBe(true);
  });

  it('derives a stable key for old agents without one', async () => {
    const data = { orderId: 'o9', status: 'PRINTING' };
    expect(socketEventKey('K1', 'print:status', data)).toBe(
      socketEventKey('K1', 'print:status', { ...data }),
    );
    expect(await isDuplicateSocketEvent(null, 'K1', 'print:status', data))
      .toBe(false);
    expect(await isDuplicateSocketEvent(null, 'K1', 'print:status', data))
      .toBe(true);
    // Different shop, same order id: not a duplicate.
    expect(await isDuplicateSocketEvent(null, 'K2', 'print:status', data))
      .toBe(false);
  });

  it('DB-backed dedupe survives via IdempotencyRecord', async () => {
    const store = new Map<string, any>();
    const prisma: any = {
      idempotencyRecord: {
        create: jest.fn(async ({ data }: any) => {
          const k = `${data.scope}|${data.key}`;
          if (store.has(k)) {
            const err: any = new Error('unique');
            err.code = 'P2002';
            throw err;
          }
          store.set(k, data);
          return data;
        }),
        findUnique: jest.fn(async ({ where }: any) =>
          store.get(`${where.scope_key.scope}|${where.scope_key.key}`) ?? null),
        update: jest.fn(async ({ where, data }: any) => {
          const k = `${where.scope_key.scope}|${where.scope_key.key}`;
          store.set(k, { ...store.get(k), ...data });
        }),
      },
    };
    const data = { orderId: 'o1', idempotencyKey: 'print:ack:zzz' };
    expect(await isDuplicateSocketEvent(prisma, 'K1', 'print:ack', data))
      .toBe(false);
    expect(await isDuplicateSocketEvent(prisma, 'K1', 'print:ack', data))
      .toBe(true);
  });
});

describe('gap wave-2: day-end exact commission', () => {
  it('paisa-exact sums and commission', () => {
    const summary = summarizeDayEnd(
      [
        { amount: '40.00', method: 'CASH', orderId: 'o1', kioskId: 'K1' },
        { amount: 7.5, method: 'BKASH', orderId: 'o2', kioskId: 'K1' },
        { amount: '0.10', method: 'CASH', orderId: 'o3', kioskId: 'K1' },
        { amount: '0.20', method: 'CASH', orderId: 'o4', kioskId: 'K1' },
      ],
      15,
      'K1',
    );
    expect(summary.cashCollected).toBe(40.3);
    expect(summary.grossCollected).toBe(47.8);
    expect(summary.commissionAmount).toBe(7.17);
    expect(summary.shopDue).toBe(0);
    expect(summary.platformDueToShop).toBe(0.33);
  });
});
