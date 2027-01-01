export declare const TEMPLATE_ASSET_OWNER = "TEMPLATE_ASSET";
export declare const AMBIGUOUS_OWNER = "AMBIGUOUS";
export declare function findFileOwnerKioskId(prisma: any, keyOrFilename: string): Promise<string | null>;
export declare function kioskOwnsFile(prisma: any, keyOrFilename: string, kioskDeviceId: string): Promise<boolean>;
