import * as crypto from 'crypto';

/**
 * Backend socket-event dedupe (gap wave-2, duplicate print-er shesh
 * faka). The agent attaches a stable idempotencyKey to ack / status /
 * completed / failed / rendered / sync events (deterministic:
 * device + event + job identity + status), so a reconnect replay or
 * offline-queue resend carries the identical key.
 *
 * Semantics:
 *  - Same device + event + key + same payload  -> duplicate: the
 *    handler must NOT run again (no second dispatch/print/status).
 *  - Same key + different payload (e.g. re-render produced a new
 *    file path) -> not a duplicate: process, and the new payload
 *    hash becomes the recorded one.
 *  - No key (old agent) -> a key is derived the same deterministic
 *    way from device + event + identity + status.
 *
 * Records live in IdempotencyRecord (scope socket:<device>:<event>,
 * 7-day TTL) so dedupe survives backend restarts and works across
 * instances. If that table is unavailable (migration pending, unit
 * tests, DB blip) an in-process store with identical semantics is
 * used — dedupe degrades, it never blocks a legitimate event.
 */

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_MEMORY = 10000;

const memoryStore = new Map<string, { hash: string; expiresAt: number }>();

export function clearSocketDedupeMemoryStore(): void {
  memoryStore.clear();
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(',')}}`;
}

export function socketEventKey(
  deviceId: string,
  event: string,
  data: any,
): string | null {
  const provided = String(data?.idempotencyKey || '').trim();
  if (provided && KEY_PATTERN.test(provided)) return provided;
  const ident = data?.orderId || data?.jobId || data?.token || data?.id;
  if (!ident) return null;
  const discriminator = data?.status || '';
  const digest = crypto
    .createHash('sha256')
    .update(`${deviceId}|${event}|${ident}|${discriminator}`)
    .digest('hex');
  return `${event}:${digest.slice(0, 32)}`;
}

function payloadHash(data: any): string {
  const { idempotencyKey, ...rest } = data || {};
  return crypto
    .createHash('sha256')
    .update(stableStringify(rest))
    .digest('hex');
}

function memoryClaim(scopeKey: string, hash: string): boolean {
  const now = Date.now();
  const existing = memoryStore.get(scopeKey);
  if (existing && existing.expiresAt > now && existing.hash === hash) {
    return true; // duplicate
  }
  if (memoryStore.size >= MAX_MEMORY) {
    // Drop expired first, then oldest (Map keeps insertion order).
    for (const [k, v] of memoryStore) {
      if (v.expiresAt <= now) memoryStore.delete(k);
    }
    while (memoryStore.size >= MAX_MEMORY) {
      const oldest = memoryStore.keys().next().value;
      if (oldest === undefined) break;
      memoryStore.delete(oldest);
    }
  }
  memoryStore.set(scopeKey, { hash, expiresAt: now + TTL_MS });
  return false;
}

/**
 * Claim one socket event. Returns true when it is an exact replay
 * (same key + same payload) and the handler must skip it.
 */
export async function isDuplicateSocketEvent(
  prisma: any,
  deviceId: string | undefined,
  event: string,
  data: any,
): Promise<boolean> {
  if (!deviceId || !data || typeof data !== 'object') return false;
  const key = socketEventKey(deviceId, event, data);
  if (!key) return false;
  const scope = `socket:${deviceId}:${event}`;
  const hash = payloadHash(data);
  const delegate = prisma?.idempotencyRecord;
  if (!delegate?.create || !delegate?.findUnique) {
    return memoryClaim(`${scope}|${key}`, hash);
  }
  try {
    await delegate.create({
      data: {
        scope,
        key,
        requestHash: hash,
        status: 'COMPLETED',
        expiresAt: new Date(Date.now() + TTL_MS),
      },
    });
    return false; // first delivery
  } catch (err: any) {
    if (err?.code !== 'P2002') {
      // Table missing / DB blip: in-process dedupe still applies.
      return memoryClaim(`${scope}|${key}`, hash);
    }
  }
  // Key already claimed: duplicate only if the payload is identical.
  const existing = await delegate
    .findUnique({ where: { scope_key: { scope, key } } })
    .catch(() => null);
  if (!existing) return memoryClaim(`${scope}|${key}`, hash);
  if (existing.expiresAt && new Date(existing.expiresAt).getTime() <= Date.now()) {
    await delegate
      .update({
        where: { scope_key: { scope, key } },
        data: {
          requestHash: hash,
          expiresAt: new Date(Date.now() + TTL_MS),
        },
      })
      .catch(() => null);
    return false;
  }
  if (existing.requestHash === hash) return true;
  // Same key, new payload (re-render, corrected status detail):
  // process it and record the new hash for future replays.
  await delegate
    .update({
      where: { scope_key: { scope, key } },
      data: { requestHash: hash, expiresAt: new Date(Date.now() + TTL_MS) },
    })
    .catch(() => null);
  return false;
}
