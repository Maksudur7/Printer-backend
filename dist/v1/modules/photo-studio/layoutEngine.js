"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAPER_PRESETS = exports.PHOTO_PRESETS = exports.MM_TO_PX = exports.MM_TO_INCH = exports.DPI = void 0;
exports.convertTo300DpiPx = convertTo300DpiPx;
exports.computeSheetLayout = computeSheetLayout;
exports.DPI = 300;
exports.MM_TO_INCH = 1 / 25.4;
exports.MM_TO_PX = exports.DPI * exports.MM_TO_INCH;
exports.PHOTO_PRESETS = {
    BD_PASSPORT: {
        id: 'BD_PASSPORT',
        name: 'Bangladesh Passport (Standard)',
        widthIn: 1.5,
        heightIn: 1.9,
        widthPx: 450,
        heightPx: 570,
        description: '1.5 x 1.9 in (450 x 570 px)',
        defaultBgColor: '#FFFFFF',
    },
    BD_EPASSPORT_NID: {
        id: 'BD_EPASSPORT_NID',
        name: 'BD e-Passport / NID Official',
        widthMm: 40,
        heightMm: 50,
        widthPx: 472,
        heightPx: 591,
        description: '40 x 50 mm (472 x 591 px)',
        defaultBgColor: '#38BDF8',
    },
    STAMP_SIZE: {
        id: 'STAMP_SIZE',
        name: 'Stamp Size Photo',
        widthIn: 0.8,
        heightIn: 1.0,
        widthPx: 240,
        heightPx: 300,
        description: '0.8 x 1.0 in (240 x 300 px)',
        defaultBgColor: '#FFFFFF',
    },
    US_INDIAN_VISA: {
        id: 'US_INDIAN_VISA',
        name: 'US & Indian Visa (2x2 Square)',
        widthIn: 2.0,
        heightIn: 2.0,
        widthPx: 600,
        heightPx: 600,
        description: '2.0 x 2.0 in (600 x 600 px)',
        defaultBgColor: '#FFFFFF',
    },
    SCHENGEN_UK_VISA: {
        id: 'SCHENGEN_UK_VISA',
        name: 'Schengen / UK Visa',
        widthMm: 35,
        heightMm: 45,
        widthPx: 413,
        heightPx: 531,
        description: '35 x 45 mm (413 x 531 px)',
        defaultBgColor: '#FFFFFF',
    },
    JOINT_PHOTO: {
        id: 'JOINT_PHOTO',
        name: 'Joint Photo (Landscape Couple/Family)',
        widthIn: 2.0,
        heightIn: 1.5,
        widthPx: 600,
        heightPx: 450,
        description: '2.0 x 1.5 in (600 x 450 px)',
        defaultBgColor: '#38BDF8',
    },
    '4R_SINGLE_PRINT': {
        id: '4R_SINGLE_PRINT',
        name: '4R Single Photo (Full Frame)',
        widthIn: 4.0,
        heightIn: 6.0,
        widthPx: 1200,
        heightPx: 1800,
        description: '4.0 x 6.0 in (1200 x 1800 px)',
        defaultBgColor: '#FFFFFF',
    },
    ID_CARD_CR80: {
        id: 'ID_CARD_CR80',
        name: 'CR-80 Standard ID Card',
        widthIn: 2.125,
        heightIn: 3.375,
        widthPx: 638,
        heightPx: 1013,
        description: '2.125 x 3.375 in (638 x 1013 px)',
        defaultBgColor: '#FFFFFF',
    },
};
exports.PAPER_PRESETS = {
    '4R': {
        id: '4R',
        name: '4R (4 x 6 in Photo Paper)',
        widthIn: 4.0,
        heightIn: 6.0,
        widthPx: 1200,
        heightPx: 1800,
        description: '1200 x 1800 px @ 300 DPI',
    },
    A4: {
        id: 'A4',
        name: 'A4 Document Paper',
        widthIn: 8.267,
        heightIn: 11.692,
        widthMm: 210,
        heightMm: 297,
        widthPx: 2480,
        heightPx: 3508,
        description: '2480 x 3508 px @ 300 DPI',
    },
    A5: {
        id: 'A5',
        name: 'A5 Half Sheet',
        widthIn: 5.827,
        heightIn: 8.267,
        widthMm: 148,
        heightMm: 210,
        widthPx: 1748,
        heightPx: 2480,
        description: '1748 x 2480 px @ 300 DPI',
    },
    CUSTOM_PAPER: {
        id: 'CUSTOM_PAPER',
        name: 'Custom Paper Size',
        widthIn: 4.0,
        heightIn: 6.0,
        widthPx: 1200,
        heightPx: 1800,
        description: 'User specified dimensions',
    },
};
function convertTo300DpiPx(value, unit) {
    if (!value || isNaN(value) || value <= 0)
        return 0;
    switch (unit) {
        case 'in':
            return Math.round(value * exports.DPI);
        case 'mm':
            return Math.round((value / 25.4) * exports.DPI);
        case 'px':
            return Math.round(value);
    }
}
function computeSheetLayout(options) {
    const { gapPx = 20, outerMarginPx = 25, requestedCopies, autoRotatePaper = true, } = options;
    let { paperWidthPx, paperHeightPx, photoWidthPx, photoHeightPx } = options;
    paperWidthPx = Math.max(300, paperWidthPx);
    paperHeightPx = Math.max(300, paperHeightPx);
    photoWidthPx = Math.max(50, photoWidthPx);
    photoHeightPx = Math.max(50, photoHeightPx);
    const calculateGrid = (pWidth, pHeight) => {
        const usableW = Math.max(0, pWidth - 2 * outerMarginPx);
        const usableH = Math.max(0, pHeight - 2 * outerMarginPx);
        const cols = Math.max(0, Math.floor((usableW + gapPx) / (photoWidthPx + gapPx)));
        const rows = Math.max(0, Math.floor((usableH + gapPx) / (photoHeightPx + gapPx)));
        const capacity = cols * rows;
        return { pWidth, pHeight, cols, rows, capacity };
    };
    let best = calculateGrid(paperWidthPx, paperHeightPx);
    if (autoRotatePaper) {
        const rotated = calculateGrid(paperHeightPx, paperWidthPx);
        if (rotated.capacity > best.capacity) {
            best = rotated;
        }
    }
    const { pWidth, pHeight, cols, rows, capacity } = best;
    const targetCount = requestedCopies && requestedCopies > 0
        ? Math.min(requestedCopies, capacity)
        : capacity;
    const actualColsUsed = Math.min(cols, targetCount > 0 ? targetCount : cols);
    const actualRowsUsed = cols > 0 ? Math.ceil(targetCount / cols) : 0;
    const blockWidth = actualColsUsed > 0 ? actualColsUsed * photoWidthPx + (actualColsUsed - 1) * gapPx : 0;
    const blockHeight = actualRowsUsed > 0 ? actualRowsUsed * photoHeightPx + (actualRowsUsed - 1) * gapPx : 0;
    const marginLeft = Math.max(outerMarginPx, Math.floor((pWidth - blockWidth) / 2));
    const marginTop = Math.max(outerMarginPx, Math.floor((pHeight - blockHeight) / 2));
    const slots = [];
    for (let i = 0; i < targetCount; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const x = marginLeft + c * (photoWidthPx + gapPx);
        const y = marginTop + r * (photoHeightPx + gapPx);
        slots.push({
            index: i,
            x,
            y,
            width: photoWidthPx,
            height: photoHeightPx,
            col: c,
            row: r,
        });
    }
    const statusBadge = `Paper: ${pWidth}x${pHeight} px @ 300 DPI | Grid: ${actualColsUsed}x${actualRowsUsed} (${slots.length} Photos) | Status: Print Ready`;
    return {
        paperWidthPx: pWidth,
        paperHeightPx: pHeight,
        photoWidthPx,
        photoHeightPx,
        cols,
        rows,
        maxCapacity: capacity,
        actualCount: slots.length,
        gapPx,
        marginLeft,
        marginTop,
        slots,
        isPaperLandscape: pWidth > pHeight,
        statusBadge,
    };
}
//# sourceMappingURL=layoutEngine.js.map