"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UPLOAD_PAPERS = void 0;
exports.printOptionsFrom = printOptionsFrom;
exports.printRefusal = printRefusal;
exports.loadPrintOptions = loadPrintOptions;
exports.UPLOAD_PAPERS = [
    'A4', 'LEGAL', 'LETTER', 'A3', 'A5', '4R', '5R', '6R', '8R',
];
const ALIASES = {
    '4R': 'PHOTO_4X6', '4X6': 'PHOTO_4X6', '10X15': 'PHOTO_4X6',
    '5R': 'PHOTO_5X7', '5X7': 'PHOTO_5X7', '13X18': 'PHOTO_5X7',
    '6R': 'PHOTO_6X8', '6X8': 'PHOTO_6X8', '15X20': 'PHOTO_6X8',
    '8R': 'PHOTO_8X10', '8X10': 'PHOTO_8X10', '20X25': 'PHOTO_8X10',
};
const PHOTO_FALLBACK = {
    PHOTO_4X6: ['PHOTO_5X7', 'PHOTO_6X8', 'PHOTO_8X10', 'A4'],
    PHOTO_5X7: ['PHOTO_6X8', 'PHOTO_8X10', 'A4'],
    PHOTO_6X8: ['PHOTO_8X10', 'A4'],
    PHOTO_8X10: ['A4'],
};
const normalizePaper = (value) => {
    const key = value.trim().toUpperCase().replace(/ /g, '').replace(/-/g, '_');
    return ALIASES[key] ?? key;
};
function canPrint(printer, paper, color) {
    const wanted = normalizePaper(paper);
    const photo = wanted in PHOTO_FALLBACK;
    if ((color || photo) && !printer.supportsColor)
        return false;
    const known = Array.isArray(printer.paperSizes)
        ? printer.paperSizes
            .filter((p) => typeof p === 'string')
            .map(normalizePaper)
        : [];
    if (!known.length)
        return true;
    if (known.includes(wanted))
        return true;
    if (photo)
        return PHOTO_FALLBACK[wanted].some((p) => known.includes(p));
    return wanted === 'A4' && known.includes('LEGAL');
}
const hasDuplex = (printer) => printer.capabilities
    ?.supportsDuplex === true;
function canDuplex(printers, paper, color) {
    const able = printers.filter((p) => canPrint(p, paper, color));
    const photo = normalizePaper(paper) in PHOTO_FALLBACK;
    const roles = photo ? ['photo', 'color'] : [color ? 'color' : 'bw'];
    for (const role of roles) {
        const assigned = able.find((p) => String(p.role ?? '').toLowerCase() === role);
        if (assigned)
            return hasDuplex(assigned);
    }
    return able.some(hasDuplex);
}
function printOptionsFrom(printers) {
    if (!printers?.length)
        return null;
    const papers = exports.UPLOAD_PAPERS.filter((id) => printers.some((p) => canPrint(p, id, false))).map((id) => {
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
function printRefusal(options, paper, isColor, isDuplex) {
    if (!options)
        return null;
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
async function loadPrintOptions(prisma, kioskRowId) {
    if (!kioskRowId || !prisma?.printer?.findMany)
        return null;
    const printers = await prisma.printer
        .findMany({
        where: { kioskId: kioskRowId, isActive: true },
        select: { supportsColor: true, paperSizes: true, capabilities: true, role: true },
    })
        .catch(() => []);
    return printOptionsFrom(printers);
}
//# sourceMappingURL=print-options.js.map