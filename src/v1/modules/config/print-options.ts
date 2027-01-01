/**
 * What a shop's printers can do with a customer's own file.
 *
 * Mirrors the shop app's printer_routing.py, so the website never offers
 * something the shop PC would refuse to route. Change the two together.
 */

export interface PaperOption {
  id: string;
  color: boolean;
  /** Two-sided, for a black and white job. */
  duplex: boolean;
  colorDuplex: boolean;
}

/** null = the shop PC has not told us about its printers: offer everything. */
export type PrintOptions = { papers: PaperOption[] } | null;

export const UPLOAD_PAPERS = [
  'A4', 'LEGAL', 'LETTER', 'A3', 'A5', '4R', '5R', '6R', '8R',
];

const ALIASES: Record<string, string> = {
  '4R': 'PHOTO_4X6', '4X6': 'PHOTO_4X6', '10X15': 'PHOTO_4X6',
  '5R': 'PHOTO_5X7', '5X7': 'PHOTO_5X7', '13X18': 'PHOTO_5X7',
  '6R': 'PHOTO_6X8', '6X8': 'PHOTO_6X8', '15X20': 'PHOTO_6X8',
  '8R': 'PHOTO_8X10', '8X10': 'PHOTO_8X10', '20X25': 'PHOTO_8X10',
};

/** Photo sizes a bigger sheet can stand in for. */
const PHOTO_FALLBACK: Record<string, string[]> = {
  PHOTO_4X6: ['PHOTO_5X7', 'PHOTO_6X8', 'PHOTO_8X10', 'A4'],
  PHOTO_5X7: ['PHOTO_6X8', 'PHOTO_8X10', 'A4'],
  PHOTO_6X8: ['PHOTO_8X10', 'A4'],
  PHOTO_8X10: ['A4'],
};

const normalizePaper = (value: string) => {
  const key = value.trim().toUpperCase().replace(/ /g, '').replace(/-/g, '_');
  return ALIASES[key] ?? key;
};

interface PrinterRow {
  supportsColor?: boolean | null;
  paperSizes?: unknown;
  capabilities?: unknown;
  role?: string | null;
}

function canPrint(printer: PrinterRow, paper: string, color: boolean): boolean {
  const wanted = normalizePaper(paper);
  const photo = wanted in PHOTO_FALLBACK;
  // The shop app treats every photo-paper job as a colour job.
  if ((color || photo) && !printer.supportsColor) return false;
  const known = Array.isArray(printer.paperSizes)
    ? printer.paperSizes
        .filter((p): p is string => typeof p === 'string')
        .map(normalizePaper)
    : [];
  if (!known.length) return true; // unknown paper list: usable
  if (known.includes(wanted)) return true;
  if (photo) return PHOTO_FALLBACK[wanted].some((p) => known.includes(p));
  return wanted === 'A4' && known.includes('LEGAL');
}

const hasDuplex = (printer: PrinterRow) =>
  (printer.capabilities as { supportsDuplex?: unknown } | null | undefined)
    ?.supportsDuplex === true;

function canDuplex(printers: PrinterRow[], paper: string, color: boolean): boolean {
  const able = printers.filter((p) => canPrint(p, paper, color));
  // A printer the admin assigned to this kind of job always gets it.
  const photo = normalizePaper(paper) in PHOTO_FALLBACK;
  const roles = photo ? ['photo', 'color'] : [color ? 'color' : 'bw'];
  for (const role of roles) {
    const assigned = able.find((p) => String(p.role ?? '').toLowerCase() === role);
    if (assigned) return hasDuplex(assigned);
  }
  return able.some(hasDuplex);
}

export function printOptionsFrom(printers: PrinterRow[] | null | undefined): PrintOptions {
  if (!printers?.length) return null;
  const papers = UPLOAD_PAPERS.filter((id) =>
    printers.some((p) => canPrint(p, id, false)),
  ).map((id) => {
    const color = printers.some((p) => canPrint(p, id, true));
    return {
      id,
      color,
      duplex: canDuplex(printers, id, false),
      colorDuplex: color && canDuplex(printers, id, true),
    };
  });
  return papers.length ? { papers } : null;
}

/** Bengali reason this shop cannot print the choice, or null if it can. */
export function printRefusal(
  options: PrintOptions,
  paper: string,
  isColor: boolean,
  isDuplex: boolean,
): string | null {
  if (!options) return null;
  const option = options.papers.find((p) => p.id === paper);
  if (!option) {
    return `এই দোকানে ${paper} কাগজে প্রিন্ট হয় না। অন্য সাইজ বেছে নিন।`;
  }
  if (isColor && !option.color) {
    return `এই দোকানে ${paper} কাগজে রঙিন প্রিন্ট হয় না। সাদা-কালো বেছে নিন।`;
  }
  if (isDuplex && !(isColor ? option.colorDuplex : option.duplex)) {
    return 'এই দোকানে দুই পাশে প্রিন্ট হয় না। এক পাশে বেছে নিন।';
  }
  return null;
}

export async function loadPrintOptions(
  prisma: any,
  kioskRowId: string | null | undefined,
): Promise<PrintOptions> {
  if (!kioskRowId || !prisma?.printer?.findMany) return null;
  // A read failure must not stop sales: fall back to "unknown".
  const printers = await prisma.printer
    .findMany({
      where: { kioskId: kioskRowId, isActive: true },
      select: { supportsColor: true, paperSizes: true, capabilities: true, role: true },
    })
    .catch(() => []);
  return printOptionsFrom(printers);
}
