interface SnapshotTable {
    key: string;
    model: string;
    delegate: string;
    natural?: string[][];
    singleton?: boolean;
}
export declare const SNAPSHOT_TABLES: SnapshotTable[];
export interface Snapshot {
    meta: {
        exportedAt: string;
        version: string;
        counts: Record<string, number>;
    };
    data: Record<string, any[]>;
}
export declare function readSnapshot(db: any): Promise<Snapshot>;
export declare function writeSnapshot(db: any, data: Record<string, any[]>): Promise<Record<string, number>>;
export {};
