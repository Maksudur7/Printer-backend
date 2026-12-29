export type TemplateAssetKind = 'png' | 'jpg' | 'pdf' | 'svg' | 'html' | 'json';
export declare const TEMPLATE_ASSET_MAX_BYTES: number;
export declare const TEMPLATE_ASSET_TEXT_MAX_BYTES: number;
export declare const ASSET_CONTENT_TYPES: Record<TemplateAssetKind, string>;
export declare function assetKindFromName(name: string): TemplateAssetKind | null;
export declare function sniffAssetKind(buffer: Buffer): TemplateAssetKind | null;
export interface AssetValidation {
    kind: TemplateAssetKind;
    text?: string;
    json?: unknown;
}
export declare function validateTemplateAsset(file: {
    originalname?: string;
    buffer?: Buffer;
    size?: number;
} | undefined): AssetValidation;
export declare function sanitizeTemplateMarkup(markup: string): string;
export declare function extractHtmlFragment(html: string): {
    body: string;
    style: string;
};
