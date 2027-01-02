import { ServiceUnavailableException } from '@nestjs/common';
import type { ResolvedAppConfig } from './app-config';
import { type PrintOptions } from './print-options';
export declare const SHOP_PAYMENT_METHODS: readonly ["CASH", "BKASH", "NAGAD", "CARD"];
export type ShopPaymentMethod = (typeof SHOP_PAYMENT_METHODS)[number];
export declare const DEFAULT_PAYMENT_METHODS: ShopPaymentMethod[];
export interface ShopPriceOverrides {
    bwPrice?: number;
    colorPrice?: number;
    photo4RPrice?: number;
    designPrices?: Record<string, number>;
    documentPrices?: Record<string, number>;
}
export declare function parsePriceOverrides(input: unknown): ShopPriceOverrides;
export declare function validatePriceOverrides(input: unknown): ShopPriceOverrides | null;
export declare function parsePaymentMethods(input: unknown): ShopPaymentMethod[];
export declare function validatePaymentMethods(input: unknown): ShopPaymentMethod[] | null;
export declare function applyPriceOverrides(config: ResolvedAppConfig, overrides: ShopPriceOverrides | null | undefined): ResolvedAppConfig;
export declare function shopMethodFor(method: unknown): ShopPaymentMethod | null;
export declare function isPaymentMethodEnabled(enabled: unknown, method: unknown): boolean;
export declare function assertPaymentMethodEnabled(enabled: unknown, method: unknown): void;
export declare const NEW_SHOP_COMMISSION = 0;
export declare function sanitizeSoftwareVersion(v: unknown): string | undefined;
export declare const LOCKABLE_FEATURES: readonly ["photo", "upload", "design", "document", "templates", "suit", "reprint"];
export type LockableFeature = (typeof LOCKABLE_FEATURES)[number];
export interface ShopLocks {
    shopLocked: boolean;
    lockedFeatures: LockableFeature[];
    featureLocks: Record<string, boolean>;
    priceEditLocked: boolean;
    paymentEditLocked: boolean;
    removed?: boolean;
}
export declare const NO_LOCKS: ShopLocks;
export declare function parseLockedFeatures(input: unknown): LockableFeature[];
export declare function validateLockedFeatures(input: unknown): LockableFeature[] | null;
export declare const FEATURE_LOCK_KEYS: readonly ["photo", "upload", "design", "document", "template", "reprint", "suit"];
export declare function featureLocksObject(locked: readonly string[] | null | undefined): Record<string, boolean>;
export declare function lockedFeaturesFromBody(body: any): LockableFeature[] | null | undefined;
export declare function parseShopLocks(kiosk: any): ShopLocks;
export declare function assertShopNotLocked(locks: ShopLocks | null | undefined): void;
export declare function assertFeatureNotLocked(locks: ShopLocks | null | undefined, feature: string): void;
export declare const PRINTER_ROLES: readonly ["auto", "general", "photo", "upload", "document", "design", "template", "bw", "color"];
export type PrinterRole = (typeof PRINTER_ROLES)[number];
export declare function validatePrinterRole(input: unknown): PrinterRole | null;
export declare function selectPrinterForRole(printers: any[] | undefined | null, role?: PrinterRole | string | null, isColor?: boolean): any | null;
export interface ShopSettings {
    deviceId: string;
    name: string | null;
    priceOverrides: ShopPriceOverrides;
    paymentMethods: ShopPaymentMethod[];
    locks: ShopLocks;
    printerRoles: Record<string, string>;
    printOptions: PrintOptions;
    neverConnected: boolean;
    online: boolean;
}
interface KioskPrismaLike {
    kiosk?: {
        findUnique(args: any): Promise<any>;
    };
    printer?: {
        findMany(args: any): Promise<any[]>;
    };
}
export declare function liveStatus(kiosk: {
    status: string;
    lastHeartbeat?: Date | string | null;
}): string;
export declare function configUnavailable(): ServiceUnavailableException;
export declare function loadShopSettings(prisma: KioskPrismaLike, kioskDeviceId?: string | null): Promise<ShopSettings | null>;
export declare function loadShopSettingsStrict(prisma: KioskPrismaLike, kioskDeviceId?: string | null): Promise<ShopSettings | null>;
export {};
