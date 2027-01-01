export type MoneyInput = number | string | {
    toString(): string;
} | null | undefined;
export declare function isDecimalLike(v: unknown): v is {
    toString(): string;
};
export declare function toPaisa(value: MoneyInput): number;
export declare function fromPaisa(paisa: number): number;
export declare function money(value: MoneyInput): number;
export declare function moneyString(value: MoneyInput): string;
export declare function addMoney(...values: MoneyInput[]): number;
export declare function subMoney(a: MoneyInput, b: MoneyInput): number;
export declare function mulQty(unitPrice: MoneyInput, qty: number): number;
export declare function mulRate(amount: MoneyInput, multiplier: MoneyInput): number;
export declare function percentOf(amount: MoneyInput, percent: MoneyInput): number;
export declare function compareMoney(a: MoneyInput, b: MoneyInput): number;
export declare function moneyEquals(a: MoneyInput, b: MoneyInput): boolean;
export declare function moneyCovers(paid: MoneyInput, total: MoneyInput): boolean;
export declare function decimalsToNumbers<T>(value: T): T;
