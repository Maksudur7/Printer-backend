import { EventEmitter } from 'events';
export declare const endShopSessions: (deviceId: string) => boolean;
export declare const onShopSessionsEnd: (handler: (deviceId: string) => void) => EventEmitter<[never]>;
