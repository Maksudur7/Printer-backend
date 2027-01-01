export declare function printerAgentState(p: any): {
    supportsColor: boolean;
    supportsBW: boolean;
    isActive: boolean;
    driverName: any;
    portName: any;
    isNetwork: boolean;
    status: any;
    paperSizes: any;
    queueCount: number | null;
    agentDefault: boolean;
    capabilities: unknown;
    lastSeenAt: Date;
};
export declare function syncPrinters(prisma: any, kioskRowId: string, printers: unknown): Promise<number>;
export declare function printerRolesMap(printers: any[] | undefined | null): Record<string, string>;
