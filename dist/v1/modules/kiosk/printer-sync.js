"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.printerAgentState = printerAgentState;
exports.syncPrinters = syncPrinters;
exports.printerRolesMap = printerRolesMap;
const shop_config_1 = require("../config/shop-config");
function sanitizeCapabilities(v) {
    if (Array.isArray(v)) {
        return v
            .filter((x) => typeof x === 'string' && x.trim())
            .map((x) => x.trim().slice(0, 32))
            .slice(0, 20);
    }
    if (v && typeof v === 'object') {
        const out = {};
        for (const [key, value] of Object.entries(v)) {
            if (Object.keys(out).length >= 20)
                break;
            if (['boolean', 'number'].includes(typeof value)) {
                out[key.slice(0, 32)] = value;
            }
            else if (typeof value === 'string') {
                out[key.slice(0, 32)] = value.slice(0, 64);
            }
        }
        return out;
    }
    return null;
}
function printerAgentState(p) {
    const queue = Math.floor(Number(p?.queueCount));
    const capabilities = sanitizeCapabilities(p?.capabilities);
    const capColor = capabilities && !Array.isArray(capabilities)
        ? capabilities.color ?? capabilities.isColor
        : Array.isArray(capabilities)
            ? capabilities.includes('color')
            : undefined;
    return {
        supportsColor: !!(p?.supportsColor ?? p?.isColor ?? capColor),
        supportsBW: p?.supportsBW !== undefined ? !!p.supportsBW : true,
        isActive: true,
        driverName: p?.driverName || null,
        portName: p?.portName || null,
        isNetwork: !!p?.isNetwork,
        status: typeof p?.status === 'string' && p.status.trim()
            ? p.status.trim().slice(0, 32)
            : null,
        paperSizes: Array.isArray(p?.paperSizes)
            ? p.paperSizes
                .filter((x) => typeof x === 'string' && x.trim())
                .map((x) => x.trim().slice(0, 32))
                .slice(0, 20)
            : null,
        queueCount: Number.isFinite(queue) && queue >= 0 ? Math.min(queue, 10000) : null,
        agentDefault: !!(p?.agentDefault ?? p?.isDefault ?? p?.default),
        capabilities,
        lastSeenAt: new Date(),
    };
}
const agentRole = (p) => {
    const role = String(p?.role ?? '').trim().toLowerCase();
    return shop_config_1.PRINTER_ROLES.includes(role) ? role : null;
};
async function syncPrinters(prisma, kioskRowId, printers) {
    const list = (Array.isArray(printers) ? printers : [])
        .filter((p) => p && typeof p.windowsName === 'string' && p.windowsName.trim())
        .slice(0, 50);
    if (!list.length || !prisma?.printer)
        return 0;
    const existing = await prisma.printer
        .findMany({
        where: { kioskId: kioskRowId },
        select: { id: true, windowsName: true, role: true, isDefault: true },
    })
        .catch(() => []);
    const byName = new Map(existing.map((p) => [p.windowsName, p]));
    let defaultTaken = existing.some((p) => p.isDefault);
    await prisma.printer
        .updateMany({
        where: {
            kioskId: kioskRowId,
            windowsName: { notIn: list.map((p) => p.windowsName) },
        },
        data: { isActive: false },
    })
        .catch(() => null);
    for (const p of list) {
        const agentState = printerAgentState(p);
        const current = byName.get(p.windowsName);
        const role = agentRole(p);
        if (role && !current?.role)
            agentState.role = role;
        if (agentState.agentDefault && !defaultTaken) {
            agentState.isDefault = true;
            defaultTaken = true;
        }
        await prisma.printer.upsert({
            where: {
                kioskId_windowsName: { kioskId: kioskRowId, windowsName: p.windowsName },
            },
            update: agentState,
            create: {
                windowsName: p.windowsName,
                displayName: p.displayName || p.windowsName,
                ...agentState,
                kiosk: { connect: { id: kioskRowId } },
            },
        });
    }
    return list.length;
}
function printerRolesMap(printers) {
    const roles = {};
    for (const p of printers || []) {
        if (p?.role && p?.windowsName && p.isActive !== false) {
            const role = String(p.role).toLowerCase();
            roles[role] = p.windowsName;
            roles[role.toUpperCase()] = p.windowsName;
        }
    }
    return roles;
}
//# sourceMappingURL=printer-sync.js.map