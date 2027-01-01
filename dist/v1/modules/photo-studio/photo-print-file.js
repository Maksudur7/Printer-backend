"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.photoPrintFile = photoPrintFile;
const PRINTABLE_STATUSES = ['READY', 'PRINTING', 'COMPLETED'];
function photoPrintFile(job) {
    if (!job || !PRINTABLE_STATUSES.includes(String(job.status)))
        return null;
    return job.sheetImagePath || job.processedImagePath || null;
}
//# sourceMappingURL=photo-print-file.js.map