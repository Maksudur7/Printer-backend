"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DETAILS_ERASED_MESSAGE = exports.RETENTION_DEFAULT_DAYS = void 0;
exports.retentionDays = retentionDays;
exports.retentionPolicy = retentionPolicy;
exports.retentionCutoff = retentionCutoff;
exports.detailsErased = detailsErased;
exports.RETENTION_DEFAULT_DAYS = {
    staging: 1,
    originals: 7,
    processed: 30,
    designs: 90,
    documents: 90,
    backups: 30,
};
const RETENTION_ENV = {
    staging: 'RETENTION_STAGING_DAYS',
    originals: 'RETENTION_ORIGINAL_DAYS',
    processed: 'RETENTION_PROCESSED_DAYS',
    designs: 'RETENTION_DESIGN_DAYS',
    documents: 'RETENTION_DOCUMENT_DAYS',
    backups: 'RETENTION_BACKUP_DAYS',
};
function retentionDays(key, env = process.env) {
    const raw = parseInt(env[RETENTION_ENV[key]] || '', 10);
    return Number.isFinite(raw) && raw >= 0 ? raw : exports.RETENTION_DEFAULT_DAYS[key];
}
function retentionPolicy(env = process.env) {
    return {
        unit: 'days',
        stagingDays: retentionDays('staging', env),
        originalsDays: retentionDays('originals', env),
        processedDays: retentionDays('processed', env),
        sheetsDays: retentionDays('processed', env),
        thumbnailsDays: retentionDays('processed', env),
        designsDays: retentionDays('designs', env),
        documentsDays: retentionDays('documents', env),
        backupsDays: retentionDays('backups', env),
    };
}
function retentionCutoff(key, now = new Date(), env = process.env) {
    return new Date(now.getTime() - retentionDays(key, env) * 24 * 60 * 60 * 1000);
}
function detailsErased(details, createdAt, key) {
    if (details?.erased === true)
        return true;
    return new Date(createdAt) < retentionCutoff(key) &&
        Object.keys(details ?? {}).length === 0;
}
exports.DETAILS_ERASED_MESSAGE = 'এই কাজের লেখা তথ্য মুছে ফেলা হয়েছে। নতুন করে অর্ডার দিন।';
//# sourceMappingURL=retention.js.map