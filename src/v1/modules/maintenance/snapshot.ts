/**
 * The JSON database snapshot: every model, written and restored in an
 * order where a row's parents always come first. backup.service.spec.ts
 * fails if a model is added to the schema and not listed here.
 */
import { Prisma } from '@prisma/client';

interface SnapshotTable {
  /** Name in the backup file (also used by backups made before this). */
  key: string;
  model: string;
  delegate: string;
  /** Unique besides id: a row already holding it is the same record. */
  natural?: string[][];
  /** Settings table with one row: the backup's row replaces any other. */
  singleton?: boolean;
}

export const SNAPSHOT_TABLES: SnapshotTable[] = [
  { key: 'configs', model: 'Config', delegate: 'config', singleton: true },
  { key: 'kiosks', model: 'Kiosk', delegate: 'kiosk', natural: [['deviceId']] },
  { key: 'printers', model: 'Printer', delegate: 'printer', natural: [['kioskId', 'windowsName']] },
  { key: 'users', model: 'User', delegate: 'user', natural: [['email']] },
  { key: 'customers', model: 'Customer', delegate: 'customer', natural: [['phone']] },
  { key: 'templates', model: 'Template', delegate: 'template', natural: [['slug']] },
  { key: 'suitAssets', model: 'SuitAsset', delegate: 'suitAsset' },
  { key: 'orders', model: 'Order', delegate: 'order' },
  { key: 'payments', model: 'Payment', delegate: 'payment', natural: [['transactionId']] },
  { key: 'photoJobs', model: 'PhotoJob', delegate: 'photoJob', natural: [['token'], ['orderId']] },
  { key: 'designJobs', model: 'DesignJob', delegate: 'designJob', natural: [['token'], ['orderId']] },
  { key: 'documentJobs', model: 'DocumentJob', delegate: 'documentJob', natural: [['token'], ['orderId']] },
  { key: 'templateJobs', model: 'TemplateJob', delegate: 'templateJob', natural: [['token'], ['orderId']] },
  { key: 'reprintLogs', model: 'ReprintLog', delegate: 'reprintLog', natural: [['orderId']] },
  { key: 'printJobs', model: 'PrintJob', delegate: 'printJob' },
  { key: 'refundRequests', model: 'RefundRequest', delegate: 'refundRequest' },
  { key: 'orderIssues', model: 'OrderIssue', delegate: 'orderIssue', natural: [['orderId']] },
  { key: 'shopSettlements', model: 'ShopSettlement', delegate: 'shopSettlement' },
  { key: 'shopLeads', model: 'ShopLead', delegate: 'shopLead', natural: [['phone']] },
  { key: 'idempotencyRecords', model: 'IdempotencyRecord', delegate: 'idempotencyRecord', natural: [['scope', 'key']] },
  { key: 'auditLogs', model: 'AdminAuditLog', delegate: 'adminAuditLog' },
  { key: 'otpCodes', model: 'OtpCode', delegate: 'otpCode' },
];

export interface Snapshot {
  meta: { exportedAt: string; version: string; counts: Record<string, number> };
  data: Record<string, any[]>;
}

/** Read every table. Run inside one transaction for a consistent copy. */
export async function readSnapshot(db: any): Promise<Snapshot> {
  const data: Record<string, any[]> = {};
  const counts: Record<string, number> = {};
  for (const { key, delegate } of SNAPSHOT_TABLES) {
    data[key] = await db[delegate].findMany();
    counts[key] = data[key].length;
  }
  return {
    meta: { exportedAt: new Date().toISOString(), version: '2.0', counts },
    data,
  };
}

/** Columns only (old backups may carry relations or dropped columns). */
function columnsOf(model: string, row: any): any {
  const fields = Prisma.dmmf.datamodel.models.find((m) => m.name === model)!.fields;
  const clean: any = {};
  for (const field of fields) {
    if (field.kind === 'object' || row[field.name] === undefined) continue;
    // Prisma rejects a plain null for a Json column.
    clean[field.name] =
      field.type === 'Json' && row[field.name] === null ? Prisma.DbNull : row[field.name];
  }
  return clean;
}

const keyOf = (row: any, fields: string[]): string | null =>
  fields.some((f) => row[f] === null || row[f] === undefined)
    ? null
    : JSON.stringify(fields.map((f) => row[f]));

const CHUNK = 500;

/**
 * Put the snapshot's rows back. Rows it holds are created, or set back to
 * the backed-up values; rows added since the backup are left alone.
 * Returns the number of rows restored per table.
 */
export async function writeSnapshot(
  db: any,
  data: Record<string, any[]>,
): Promise<Record<string, number>> {
  const restored: Record<string, number> = {};
  for (const table of SNAPSHOT_TABLES) {
    const rows = (Array.isArray(data[table.key]) ? data[table.key] : []).map(
      (row) => columnsOf(table.model, row),
    );
    restored[table.key] = rows.length;
    if (!rows.length) continue;
    const delegate = db[table.delegate];

    if (table.singleton) {
      await delegate.deleteMany({ where: { id: { notIn: rows.map((r) => r.id) } } });
    }
    const existing: any[] = await delegate.findMany();
    const ids = new Set(existing.map((r) => r.id));
    const byNatural = new Map<string, string>();
    for (const fields of table.natural ?? []) {
      for (const row of existing) {
        const key = keyOf(row, fields);
        if (key) byNatural.set(fields.join() + key, row.id);
      }
    }

    const missing: any[] = [];
    for (const row of rows) {
      let id: string | undefined = ids.has(row.id) ? row.id : undefined;
      for (const fields of table.natural ?? []) {
        const key = keyOf(row, fields);
        if (!id && key) id = byNatural.get(fields.join() + key);
      }
      // Changing an id here cascades to the rows that point at it.
      if (id) await delegate.update({ where: { id }, data: row });
      else missing.push(row);
    }
    for (let i = 0; i < missing.length; i += CHUNK) {
      await delegate.createMany({ data: missing.slice(i, i + CHUNK) });
    }
  }

  // Order numbers were written explicitly; move the counter past them.
  if (restored.orders) {
    await db.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('"Order"', 'orderNumber'), GREATEST(` +
        `(SELECT COALESCE(MAX("orderNumber"), 1) FROM "Order"), ` +
        `nextval(pg_get_serial_sequence('"Order"', 'orderNumber'))))`,
    );
  }
  return restored;
}
