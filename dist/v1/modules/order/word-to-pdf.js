"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_WORD_BYTES = void 0;
exports.findConverter = findConverter;
exports.wordKind = wordKind;
exports.warmUpWordConverter = warmUpWordConverter;
exports.wordToPdf = wordToPdf;
const common_1 = require("@nestjs/common");
const child_process_1 = require("child_process");
const fs = __importStar(require("fs"));
const os = __importStar(require("os"));
const path = __importStar(require("path"));
const logger = new common_1.Logger('WordToPdf');
exports.MAX_WORD_BYTES = 20 * 1024 * 1024;
const TIME_LIMIT_MS = 60_000;
const MAX_WAITING = 8;
const PLACES = [
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    '/usr/bin/soffice',
    '/usr/local/bin/soffice',
    '/usr/bin/libreoffice',
    '/opt/libreoffice/program/soffice',
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
];
function findConverter() {
    const chosen = process.env.SOFFICE_PATH?.trim();
    if (chosen)
        return fs.existsSync(chosen) ? chosen : null;
    return PLACES.find((p) => fs.existsSync(p)) ?? null;
}
function wordKind(bytes) {
    if (bytes.length > 8 && bytes.readUInt32BE(0) === 0xd0cf11e0) {
        return bytes.includes(Buffer.from('WordDocument', 'utf16le')) ? 'doc' : null;
    }
    if (bytes.length > 4 && bytes.readUInt32BE(0) === 0x504b0304) {
        return bytes.includes('word/document') ? 'docx' : null;
    }
    return null;
}
const setting = (where, name, value) => `<item oor:path="/org.openoffice.${where}"><prop oor:name="${name}" oor:op="fuse"><value>${value}</value></prop></item>`;
const PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
${[
    setting('Office.Common/Security/Scripting', 'MacroSecurityLevel', '3'),
    setting('Office.Common/Security/Scripting', 'DisableMacrosExecution', 'true'),
    setting('Office.Common/Security/Scripting', 'DisableActiveContent', 'true'),
    setting('Office.Common/Security/Scripting', 'BlockUntrustedRefererLinks', 'true'),
    setting('Office.Writer/Content/Update', 'Link', '0'),
    setting('Inet/Settings', 'ooInetProxyType', '2'),
    setting('Inet/Settings', 'ooInetHTTPProxyName', '127.0.0.1'),
    setting('Inet/Settings', 'ooInetHTTPProxyPort', '9'),
    setting('Inet/Settings', 'ooInetHTTPSProxyName', '127.0.0.1'),
    setting('Inet/Settings', 'ooInetHTTPSProxyPort', '9'),
].join('\n')}
</oor:items>
`;
function killTree(child) {
    if (!child.pid)
        return;
    if (process.platform === 'win32') {
        (0, child_process_1.execFile)('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => null);
        return;
    }
    try {
        process.kill(-child.pid, 'SIGKILL');
    }
    catch {
        child.kill('SIGKILL');
    }
}
function plainEnv(home) {
    const keep = ['PATH', 'Path', 'SystemRoot', 'SystemDrive', 'WINDIR', 'ProgramFiles', 'LANG', 'LC_ALL'];
    const env = { HOME: home, TEMP: home, TMP: home, TMPDIR: home };
    for (const name of keep) {
        const value = process.env[name];
        if (value)
            env[name] = value;
    }
    return env;
}
function runOffice(program, dir, profile, input) {
    const profileUrl = `file:///${profile.replace(/\\/g, '/').replace(/^\//, '')}`;
    return new Promise((resolve) => {
        const child = (0, child_process_1.spawn)(program, [
            `-env:UserInstallation=${encodeURI(profileUrl)}`,
            '--headless', '--norestore', '--nolockcheck', '--nodefault', '--nofirststartwizard',
            '--convert-to', 'pdf:writer_pdf_Export', '--outdir', dir, input,
        ], {
            cwd: dir, env: plainEnv(dir), stdio: 'ignore', windowsHide: true,
            detached: process.platform !== 'win32',
        });
        const timer = setTimeout(() => {
            logger.warn('Conversion took too long and was stopped');
            killTree(child);
            resolve(false);
        }, TIME_LIMIT_MS);
        child.once('error', (err) => {
            logger.error(`LibreOffice did not start: ${err.message}`);
            clearTimeout(timer);
            resolve(false);
        });
        child.once('exit', () => {
            clearTimeout(timer);
            resolve(true);
        });
    });
}
const newFolder = () => fs.promises.mkdtemp(path.join(os.tmpdir(), 'word-to-pdf-'));
let readyProfile = null;
async function profileToCopy(program) {
    if (readyProfile && fs.existsSync(readyProfile))
        return readyProfile;
    const dir = await newFolder();
    process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
    const profile = path.join(dir, 'profile');
    const input = path.join(dir, 'document.txt');
    await fs.promises.mkdir(path.join(profile, 'user'), { recursive: true });
    await fs.promises.writeFile(path.join(profile, 'user', 'registrymodifications.xcu'), PROFILE);
    await fs.promises.writeFile(input, 'ready');
    if (await runOffice(program, dir, profile, input) && fs.existsSync(path.join(dir, 'document.pdf'))) {
        readyProfile = profile;
        return profile;
    }
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
        .catch(() => null);
    logger.error('LibreOffice is installed but does not make PDFs');
    throw new common_1.ServiceUnavailableException('এখন Word ফাইল নেওয়া যাচ্ছে না। PDF হিসেবে সেভ করে আবার দিন।');
}
async function convert(program, bytes, kind) {
    const ready = await profileToCopy(program);
    const dir = await newFolder();
    try {
        const profile = path.join(dir, 'profile');
        const input = path.join(dir, `document.${kind}`);
        await fs.promises.cp(ready, profile, { recursive: true });
        await fs.promises.writeFile(input, bytes);
        const pdf = await runOffice(program, dir, profile, input)
            ? await fs.promises.readFile(path.join(dir, 'document.pdf')).catch(() => null)
            : null;
        if (!pdf?.length) {
            throw new common_1.BadRequestException('এই Word ফাইলটি খোলা যায়নি। PDF হিসেবে সেভ করে আবার দিন।');
        }
        return pdf;
    }
    finally {
        await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
            .catch((err) => logger.warn(`Temporary files not removed: ${err.message}`));
    }
}
let last = Promise.resolve();
let waiting = 0;
function warmUpWordConverter() {
    const program = findConverter();
    if (!program) {
        logger.warn('LibreOffice not found: Word files are refused, customers are asked for a PDF');
        return;
    }
    last = last.then(() => profileToCopy(program)).catch(() => null);
}
async function wordToPdf(bytes) {
    const kind = wordKind(bytes);
    if (!kind) {
        throw new common_1.BadRequestException('এটি ঠিক Word ফাইল নয়, অথবা পাসওয়ার্ড দেওয়া। PDF হিসেবে সেভ করে আবার দিন।');
    }
    const program = findConverter();
    if (!program) {
        throw new common_1.ServiceUnavailableException('এখানে Word ফাইল নেওয়া যাচ্ছে না। PDF হিসেবে সেভ করে আবার দিন।');
    }
    if (waiting >= MAX_WAITING) {
        throw new common_1.ServiceUnavailableException('এখন অনেক ফাইল লাইনে আছে। একটু পরে আবার দিন।');
    }
    waiting += 1;
    const run = last.then(() => convert(program, bytes, kind));
    last = run.catch(() => null);
    try {
        return await run;
    }
    finally {
        waiting -= 1;
    }
}
//# sourceMappingURL=word-to-pdf.js.map