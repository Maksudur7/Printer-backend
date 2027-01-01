export type Neck = [number, number][];
export declare function transparentPngSize(data: Buffer): {
    width: number;
    height: number;
};
export declare function parseNeck(raw: unknown, size: {
    width: number;
    height: number;
}): Neck;
