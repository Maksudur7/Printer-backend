import { ConfigService, SHOP_LOOKUP_TIMEOUT_MS } from './config.service';
import * as shopConfig from './shop-config';

describe('pricing for a shop', () => {
  const prisma = { config: { findFirst: jest.fn().mockResolvedValue(null) } };
  const service = () => new ConfigService(prisma as any);

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function lookup(result: Promise<any>, waitMs: number) {
    jest.useFakeTimers();
    jest.spyOn(shopConfig, 'loadShopSettings').mockReturnValue(result as any);
    const outcome = service().pricing('KIOSK-1').then(
      () => ({ status: 200 }),
      (err) => ({ status: err.getStatus() }),
    );
    await jest.advanceTimersByTimeAsync(waitMs);
    return outcome;
  }

  it('says not found only when the shop really is missing', async () => {
    await expect(lookup(Promise.resolve(null), 0)).resolves.toEqual({ status: 404 });
  });

  it('asks to retry when the database is too slow', async () => {
    const never = new Promise(() => undefined);
    await expect(lookup(never, SHOP_LOOKUP_TIMEOUT_MS)).resolves.toEqual({ status: 503 });
  });
});
