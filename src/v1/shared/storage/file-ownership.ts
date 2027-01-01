import { ServiceUnavailableException } from '@nestjs/common';

/**
 * Which shop owns a stored file? Used by the order-download endpoint
 * and signed-URL scope checks so an authenticated kiosk can only
 * fetch files belonging to its own shop's orders/jobs (admins are
 * unrestricted). A filename alone must never be enough.
 *
 * Returns:
 *  - the owning kiosk deviceId,
 *  - 'TEMPLATE_ASSET' for admin template-library assets (no shop),
 *  - 'AMBIGUOUS' when the same basename belongs to multiple shops
 *    (deny kiosk access; admin/signed-scope decides),
 *  - null when no order/job references the file (orphan: deny).
 * DB errors throw 503 — download authorization fails closed.
 */

export const TEMPLATE_ASSET_OWNER = 'TEMPLATE_ASSET';
export const AMBIGUOUS_OWNER = 'AMBIGUOUS';

const OWNER_MODELS: Array<{ model: string; fields: string[] }> = [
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

function basenameOf(key: string): string {
  const clean = String(key || '').replace(/\\/g, '/').split('?')[0];
  return clean.split('/').filter(Boolean).pop() || '';
}

export async function findFileOwnerKioskId(
  prisma: any,
  keyOrFilename: string,
): Promise<string | null> {
  const base = basenameOf(keyOrFilename);
  if (!base || !prisma) return null;
  const owners = new Set<string>();

  const queries = OWNER_MODELS.map(async ({ model, fields }) => {
    const delegate = prisma[model];
    if (!delegate?.findMany) return;
    const rows = await delegate.findMany({
      where: {
        OR: fields.flatMap((field) => [
          { [field]: base },
          { [field]: { endsWith: `/${base}` } },
          // Rows saved on a Windows server before paths were normalised.
          { [field]: { endsWith: `\\${base}` } },
        ]),
      },
      select: { kioskId: true },
      take: 5,
    });
    for (const row of rows || []) {
      if (row?.kioskId) owners.add(String(row.kioskId));
    }
  });

  try {
    await Promise.all(queries);
  } catch {
    throw new ServiceUnavailableException({
      code: 'FILE_OWNER_UNAVAILABLE',
      retryable: true,
      message: 'File ownership could not be verified. Please retry.',
    });
  }

  if (owners.size > 1) return AMBIGUOUS_OWNER;
  if (owners.size === 1) return [...owners][0];

  // Admin template-library asset (no owning shop).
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
    if (asset) return TEMPLATE_ASSET_OWNER;
  } catch {
    // Template table may predate migration in some deployments; the
    // order/job check above already failed closed for shop files.
  }
  return null;
}

/** True when `kioskDeviceId` may download this file (own shop only). */
export async function kioskOwnsFile(
  prisma: any,
  keyOrFilename: string,
  kioskDeviceId: string,
): Promise<boolean> {
  const owner = await findFileOwnerKioskId(prisma, keyOrFilename);
  return !!owner && owner === kioskDeviceId;
}
