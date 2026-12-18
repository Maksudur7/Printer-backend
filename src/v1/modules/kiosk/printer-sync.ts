import { PRINTER_ROLES } from '../config/shop-config';

/**
 * Agent printer sync. One payload shape everywhere:
 *   PATCH /v1/kiosks/:deviceId/printers  (kiosk secret)
 *   socket `kiosk:printers` / `kiosk:register`
 *   REST heartbeat body { printers: [...] }
 * Body: { printers: [{ windowsName, displayName?, status?, isColor?,
 *   supportsColor?, supportsBW?, paperSizes?[], isDefault?,
 *   queueCount?, driverName?, portName?, role?, capabilities? }],
 *   softwareVersion? }
 *
 * `isDefault` in the agent payload is the Windows default printer; it
 * is stored as agentDefault (and adopted as the routing isDefault
 * only until an admin picks one). Agent-reported `role` is adopted
 * only when the printer has no role yet — admin routing (role /
 * isDefault / displayName) is never overwritten by agent sync.
 * Printers the agent stops reporting are deactivated.
 */

function sanitizeCapabilities(v: unknown): unknown {
  if (Array.isArray(v)) {
    return v
      .filter((x) => typeof x === 'string' && x.trim())
      .map((x: string) => x.trim().slice(0, 32))
      .slice(0, 20);
  }
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(v as Record<string, unknown>)) {
      if (Object.keys(out).length >= 20) break;
      if (['boolean', 'number'].includes(typeof value)) {
        out[key.slice(0, 32)] = value;
      } else if (typeof value === 'string') {
        out[key.slice(0, 32)] = value.slice(0, 64);
      }
    }
    return out;
  }
  return null;
}

export function printerAgentState(p: any) {
  const queue = Math.floor(Number(p?.queueCount));
  const capabilities = sanitizeCapabilities(p?.capabilities);
  const capColor =
    capabilities && !Array.isArray(capabilities)
      ? (capabilities as any).color ?? (capabilities as any).isColor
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
    status:
      typeof p?.status === 'string' && p.status.trim()
        ? p.status.trim().slice(0, 32)
        : null,
    paperSizes: Array.isArray(p?.paperSizes)
      ? p.paperSizes
          .filter((x: any) => typeof x === 'string' && x.trim())
          .map((x: string) => x.trim().slice(0, 32))
          .slice(0, 20)
      : null,
    queueCount:
      Number.isFinite(queue) && queue >= 0 ? Math.min(queue, 10000) : null,
    agentDefault: !!(p?.agentDefault ?? p?.isDefault ?? p?.default),
    capabilities,
    lastSeenAt: new Date(),
  };
}

const agentRole = (p: any): string | null => {
  const role = String(p?.role ?? '').trim().toLowerCase();
  return (PRINTER_ROLES as readonly string[]).includes(role) ? role : null;
};

/** Upsert the reported printers for one kiosk; returns how many. */
export async function syncPrinters(
  prisma: any,
  kioskRowId: string,
  printers: unknown,
): Promise<number> {
  const list = (Array.isArray(printers) ? printers : [])
    .filter(
      (p: any) => p && typeof p.windowsName === 'string' && p.windowsName.trim(),
    )
    .slice(0, 50);
  if (!list.length || !prisma?.printer) return 0;

  const existing: any[] = await prisma.printer
    .findMany({
      where: { kioskId: kioskRowId },
      select: { id: true, windowsName: true, role: true, isDefault: true },
    })
    .catch(() => []);
  const byName = new Map(existing.map((p) => [p.windowsName, p]));
  // Admin default already chosen -> agent default never replaces it.
  let defaultTaken = existing.some((p) => p.isDefault);

  // Printers the agent no longer reports are gone: deactivate so
  // routing never targets a removed printer.
  await prisma.printer
    .updateMany({
      where: {
        kioskId: kioskRowId,
        windowsName: { notIn: list.map((p: any) => p.windowsName) },
      },
      data: { isActive: false },
    })
    .catch(() => null);

  for (const p of list) {
    const agentState: any = printerAgentState(p);
    const current = byName.get(p.windowsName);
    const role = agentRole(p);
    // Adopt agent role only into an empty slot (admin role wins).
    if (role && !current?.role) agentState.role = role;
    // Adopt Windows default as routing default only until admin picks.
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

/** { role: windowsName } for active printers with an assigned role. */
export function printerRolesMap(printers: any[] | undefined | null) {
  const roles: Record<string, string> = {};
  for (const p of printers || []) {
    if (p?.role && p?.windowsName && p.isActive !== false) {
      // Both key cases: agent contract lowercase, frontend enum uppercase.
      const role = String(p.role).toLowerCase();
      roles[role] = p.windowsName;
      roles[role.toUpperCase()] = p.windowsName;
    }
  }
  return roles;
}
