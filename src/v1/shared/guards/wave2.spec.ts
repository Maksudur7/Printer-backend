import { gatewayConfig, amountCoversOrder, parseGatewayCallback, notConfigured } from '../../modules/payments/gateways';
import { designTotal, documentTotal } from '../../modules/design-studio/design-pricing';
import { StorageService } from '../storage/storage.service';
import { OtpService } from '../../modules/job-search/otp.service';

describe('wave2 payments', () => {
  it('sandbox URLs + honest not-configured', () => {
    delete process.env.SSLCOMMERZ_STORE_ID; delete process.env.SSLCOMMERZ_STORE_PASSWORD;
    const c = gatewayConfig('SSLCOMMERZ');
    expect(c.baseUrl).toContain('sandbox');
    expect(c.configured).toBe(false);
    expect(notConfigured('BKASH').success).toBe(false);
    expect(gatewayConfig('BKASH').baseUrl).toContain('sandbox');
    expect(gatewayConfig('NAGAD').baseUrl).toContain('sandbox');
  });
  it('amount verification', () => {
    expect(amountCoversOrder(100, 100)).toBe(true);
    expect(amountCoversOrder(99.99, 100)).toBe(true);
    expect(amountCoversOrder(50, 100)).toBe(false);
    expect(amountCoversOrder(NaN, 100)).toBe(false);
  });
  it('callback parsing', () => {
    const p = parseGatewayCallback('SSLCOMMERZ', { value_a: 'o1', tran_id: 't1', val_id: 'v1', amount: '120.50', status: 'VALID' });
    expect(p).toMatchObject({ orderId: 'o1', transactionId: 't1', amount: 120.5 });
  });
});

describe('wave2 server pricing', () => {
  it('design ignores client price, clamps copies', () => {
    const r = designTotal('VISITING_CARD', 100, 'A4');
    expect(r.unitPrice).toBe(2.5); expect(r.totalAmount).toBe(250);
    expect(designTotal('BANNER', 0).copyCount).toBe(1);
  });
  it('document pricing by type/color', () => {
    expect(documentTotal('CV_RESUME', 2, 3, false).totalAmount).toBe(300);
    expect(documentTotal('CV_RESUME', 1, 1, true).totalAmount).toBe(75);
  });
});

describe('wave2 storage + otp', () => {
  it('signed local url verifies, tamper/expired fails', () => {
    process.env.JWT_SECRET = 'test-secret';
    const s = new StorageService();
    const url = s.getSignedUrl('photos/sheets/a.jpg', 600);
    const u = new URL(url);
    expect(s.verifyLocalSig(u.searchParams.get('key')!, parseInt(u.searchParams.get('exp')!), u.searchParams.get('sig')!)).toBe(true);
    expect(s.verifyLocalSig('photos/sheets/a.jpg', 1, u.searchParams.get('sig')!)).toBe(false);
    expect(url).not.toContain('/uploads/');
  });
  it('otp dev flow + token verify', async () => {
    process.env.OTP_DEV_MODE = 'true'; process.env.NODE_ENV = 'test';
    const otp = new OtpService();
    const r: any = await otp.requestOtp('01700000000');
    expect(r.devCode).toHaveLength(6);
    const token = await otp.verifyOtp('01700000000', r.devCode);
    expect(otp.verifyToken(token)).toBe('01700000000');
    expect(otp.verifyToken(token + 'x')).toBeNull();
  });
});
