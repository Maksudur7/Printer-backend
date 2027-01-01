export declare function clearSocketDedupeMemoryStore(): void;
export declare function socketEventKey(deviceId: string, event: string, data: any): string | null;
export declare function isDuplicateSocketEvent(prisma: any, deviceId: string | undefined, event: string, data: any): Promise<boolean>;
