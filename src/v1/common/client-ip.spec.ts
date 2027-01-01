import express from 'express';
import type { AddressInfo } from 'net';
import {
  aiRatePerMinute,
  DEFAULT_AI_RATE_PER_MINUTE,
  DEFAULT_RATE_PER_MINUTE,
  ratePerMinute,
  trustProxySetting,
} from './client-ip';

async function seenIp(setting: string | undefined, forwardedFor: string) {
  const app = express();
  app.set('trust proxy', trustProxySetting(setting));
  app.get('/', (req, res) => {
    res.send(req.ip);
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as AddressInfo;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { 'x-forwarded-for': forwardedFor },
    });
    return await res.text();
  } finally {
    server.close();
  }
}

describe('client IP behind proxies', () => {
  it('ignores the header unless configured', async () => {
    expect(await seenIp(undefined, '203.0.113.7')).toBe('127.0.0.1');
    expect(await seenIp('true', '203.0.113.7')).toBe('127.0.0.1');
  });

  it('uses the address added by the trusted proxy, not a forged one', async () => {
    expect(await seenIp('1', '6.6.6.6, 203.0.113.7')).toBe('203.0.113.7');
    expect(await seenIp('loopback', '203.0.113.7')).toBe('203.0.113.7');
  });

  it('falls back to the default AI limit on bad values', () => {
    for (const bad of [undefined, '', '0', '-3', 'abc', '2.5']) {
      expect(
        aiRatePerMinute({ AI_RATE_LIMIT_PER_MINUTE: bad } as NodeJS.ProcessEnv),
      ).toBe(DEFAULT_AI_RATE_PER_MINUTE);
    }
    expect(
      aiRatePerMinute({ AI_RATE_LIMIT_PER_MINUTE: '30' } as NodeJS.ProcessEnv),
    ).toBe(30);
  });

  it('takes the general limit from the environment, or a default that fits a crowd', () => {
    expect(ratePerMinute({ RATE_LIMIT_PER_MINUTE: '900' } as any)).toBe(900);
    for (const bad of [undefined, '0', 'x']) {
      expect(ratePerMinute({ RATE_LIMIT_PER_MINUTE: bad } as any)).toBe(DEFAULT_RATE_PER_MINUTE);
    }
  });
});
