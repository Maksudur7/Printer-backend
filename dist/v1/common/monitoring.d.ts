export type MonitoringFields = Record<string, unknown>;
export declare function sanitizeMonitoringFields(fields?: MonitoringFields): Record<string, string | number | boolean | null>;
export declare function emitAnalyticsEvent(type: string, fields?: MonitoringFields): void;
export declare function emitErrorEvent(type: string, fields?: MonitoringFields): void;
export declare function emitFailureEvent(type: 'payment_failed' | 'order_failed', fields?: MonitoringFields): void;
