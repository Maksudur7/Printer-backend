"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AMBIGUOUS_OWNER = exports.TEMPLATE_ASSET_OWNER = void 0;
exports.findFileOwnerKioskId = findFileOwnerKioskId;
exports.kioskOwnsFile = kioskOwnsFile;
const common_1 = require("@nestjs/common");
exports.TEMPLATE_ASSET_OWNER = 'TEMPLATE_ASSET';
exports.AMBIGUOUS_OWNER = 'AMBIGUOUS';
const OWNER_MODELS = [
    { model: 'order', fields: ['filePath', 'fileUrl'] },
    {
        model: 'photoJob',
        fields: [
            'originalImagePath',
            'restoreImagePath',
            'processedImagePath',
            'sheetImagePath',
            'thumbnailPath',
        ],
    },
    { model: 'designJob', fields: ['previewImagePath', 'printFilePath'] },
    {
        model: 'documentJob',
        fields: ['inputDataPath', 'outputFilePath', 'previewImagePath'],
    },
    { model: 'templateJob', fields: ['outputFilePath', 'previewImagePath'] },
];
function basenameOf(key) {
    const clean = String(key || '').replace(/\\/g, '/').split('?')[0];
    return clean.split('/').filter(Boolean).pop() || '';
}
async function findFileOwnerKioskId(prisma, keyOrFilename) {
    const base = basenameOf(keyOrFilename);
    if (!base || !prisma)
        return null;
    const owners = new Set();
    const queries = OWNER_MODELS.map(async ({ model, fields }) => {
        const delegate = prisma[model];
        if (!delegate?.findMany)
            return;
        const rows = await delegate.findMany({
            where: {
                OR: fields.flatMap((field) => [
                    { [field]: base },
                    { [field]: { endsWith: `/${base}` } },
                    { [field]: { endsWith: `\\${base}` } },
                ]),
            },
            select: { kioskId: true },
            take: 5,
        });
        for (const row of rows || []) {
            if (row?.kioskId)
                owners.add(String(row.kioskId));
        }
    });
    try {
        await Promise.all(queries);
    }
    catch {
        throw new common_1.ServiceUnavailableException({
            code: 'FILE_OWNER_UNAVAILABLE',
            retryable: true,
            message: 'File ownership could not be verified. Please retry.',
        });
    }
    if (owners.size > 1)
        return exports.AMBIGUOUS_OWNER;
    if (owners.size === 1)
        return [...owners][0];
    try {
        const asset = await prisma.template?.findFirst?.({
            where: {
                OR: [
                    { assetPath: base },
                    { assetPath: { endsWith: `/${base}` } },
                    { assetPath: { endsWith: `\\${base}` } },
                ],
            },
            select: { id: true },
        });
        if (asset)
            return exports.TEMPLATE_ASSET_OWNER;
    }
    catch {
    }
    return null;
}
async function kioskOwnsFile(prisma, keyOrFilename, kioskDeviceId) {
    const owner = await findFileOwnerKioskId(prisma, keyOrFilename);
    return !!owner && owner === kioskDeviceId;
}
//# sourceMappingURL=file-ownership.js.map