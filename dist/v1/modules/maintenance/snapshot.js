"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SNAPSHOT_TABLES = void 0;
exports.readSnapshot = readSnapshot;
exports.writeSnapshot = writeSnapshot;
const client_1 = require("@prisma/client");
exports.SNAPSHOT_TABLES = [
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
async function readSnapshot(db) {
    const data = {};
    const counts = {};
    for (const { key, delegate } of exports.SNAPSHOT_TABLES) {
        data[key] = await db[delegate].findMany();
        counts[key] = data[key].length;
    }
    return {
        meta: { exportedAt: new Date().toISOString(), version: '2.0', counts },
        data,
    };
}
function columnsOf(model, row) {
    const fields = client_1.Prisma.dmmf.datamodel.models.find((m) => m.name === model).fields;
    const clean = {};
    for (const field of fields) {
        if (field.kind === 'object' || row[field.name] === undefined)
            continue;
        clean[field.name] =
            field.type === 'Json' && row[field.name] === null ? client_1.Prisma.DbNull : row[field.name];
    }
    return clean;
}
const keyOf = (row, fields) => fields.some((f) => row[f] === null || row[f] === undefined)
    ? null
    : JSON.stringify(fields.map((f) => row[f]));
const CHUNK = 500;
async function writeSnapshot(db, data) {
    const restored = {};
    for (const table of exports.SNAPSHOT_TABLES) {
        const rows = (Array.isArray(data[table.key]) ? data[table.key] : []).map((row) => columnsOf(table.model, row));
        restored[table.key] = rows.length;
        if (!rows.length)
            continue;
        const delegate = db[table.delegate];
        if (table.singleton) {
            await delegate.deleteMany({ where: { id: { notIn: rows.map((r) => r.id) } } });
        }
        const existing = await delegate.findMany();
        const ids = new Set(existing.map((r) => r.id));
        const byNatural = new Map();
        for (const fields of table.natural ?? []) {
            for (const row of existing) {
                const key = keyOf(row, fields);
                if (key)
                    byNatural.set(fields.join() + key, row.id);
            }
        }
        const missing = [];
        for (const row of rows) {
            let id = ids.has(row.id) ? row.id : undefined;
            for (const fields of table.natural ?? []) {
                const key = keyOf(row, fields);
                if (!id && key)
                    id = byNatural.get(fields.join() + key);
            }
            if (id)
                await delegate.update({ where: { id }, data: row });
            else
                missing.push(row);
        }
        for (let i = 0; i < missing.length; i += CHUNK) {
            await delegate.createMany({ data: missing.slice(i, i + CHUNK) });
        }
    }
    if (restored.orders) {
        await db.$executeRawUnsafe(`SELECT setval(pg_get_serial_sequence('"Order"', 'orderNumber'), GREATEST(` +
            `(SELECT COALESCE(MAX("orderNumber"), 1) FROM "Order"), ` +
            `nextval(pg_get_serial_sequence('"Order"', 'orderNumber'))))`);
    }
    return restored;
}
//# sourceMappingURL=snapshot.js.map