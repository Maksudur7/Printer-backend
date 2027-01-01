export interface TemplateKind {
    category: string;
    subs?: string[];
    except?: string[];
    picks: string[];
}
export declare const PICKS_SHOWN = 6;
export declare const TEMPLATE_KINDS: Record<string, TemplateKind>;
export declare function kindWhere(kind: TemplateKind): Record<string, unknown>;
export declare function kindPicks(kind: TemplateKind, language: string): string[];
