import {
  BadRequestException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ChildProcess, execFile, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * Word files are turned into PDF by LibreOffice before the customer sees
 * a price, because a Word file has no page count of its own. The files
 * come from strangers, so LibreOffice gets a profile that runs no macros
 * and opens no links, none of our settings, and a time limit.
 */

const logger = new Logger('WordToPdf');

export const MAX_WORD_BYTES = 20 * 1024 * 1024;
const TIME_LIMIT_MS = 60_000;
/** One conversion runs at a time; beyond this many waiting, ask to retry. */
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

export function findConverter(): string | null {
  const chosen = process.env.SOFFICE_PATH?.trim();
  if (chosen) return fs.existsSync(chosen) ? chosen : null;
  return PLACES.find((p) => fs.existsSync(p)) ?? null;
}

/** By content, not by name: LibreOffice would open almost anything. */
export function wordKind(bytes: Buffer): 'doc' | 'docx' | null {
  if (bytes.length > 8 && bytes.readUInt32BE(0) === 0xd0cf11e0) {
    // The name of Word's own stream; Excel and others use the same container.
    return bytes.includes(Buffer.from('WordDocument', 'utf16le')) ? 'doc' : null;
  }
  if (bytes.length > 4 && bytes.readUInt32BE(0) === 0x504b0304) {
    return bytes.includes('word/document') ? 'docx' : null;
  }
  return null;
}

const setting = (where: string, name: string, value: string) =>
  `<item oor:path="/org.openoffice.${where}"><prop oor:name="${name}" oor:op="fuse"><value>${value}</value></prop></item>`;

const PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
${[
  setting('Office.Common/Security/Scripting', 'MacroSecurityLevel', '3'),
  setting('Office.Common/Security/Scripting', 'DisableMacrosExecution', 'true'),
  setting('Office.Common/Security/Scripting', 'DisableActiveContent', 'true'),
  setting('Office.Common/Security/Scripting', 'BlockUntrustedRefererLinks', 'true'),
  setting('Office.Writer/Content/Update', 'Link', '0'),
  // Any web address a document asks for goes to a port nobody answers.
  setting('Inet/Settings', 'ooInetProxyType', '2'),
  setting('Inet/Settings', 'ooInetHTTPProxyName', '127.0.0.1'),
  setting('Inet/Settings', 'ooInetHTTPProxyPort', '9'),
  setting('Inet/Settings', 'ooInetHTTPSProxyName', '127.0.0.1'),
  setting('Inet/Settings', 'ooInetHTTPSProxyPort', '9'),
].join('\n')}
</oor:items>
`;

function killTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], () => null);
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

/** Only what a program needs to run: no database address, no keys. */
function plainEnv(home: string): NodeJS.ProcessEnv {
  const keep = ['PATH', 'Path', 'SystemRoot', 'SystemDrive', 'WINDIR', 'ProgramFiles', 'LANG', 'LC_ALL'];
  const env: Record<string, string> = { HOME: home, TEMP: home, TMP: home, TMPDIR: home };
  for (const name of keep) {
    const value = process.env[name];
    if (value) env[name] = value;
  }
  return env as NodeJS.ProcessEnv;
}

/** Runs LibreOffice once; false when it did not start or took too long. */
function runOffice(program: string, dir: string, profile: string, input: string): Promise<boolean> {
  const profileUrl = `file:///${profile.replace(/\\/g, '/').replace(/^\//, '')}`;
  return new Promise<boolean>((resolve) => {
    const child = spawn(program, [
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

/**
 * LibreOffice needs several seconds to set up a new profile. It is done
 * once, with a file of our own, and every document gets a fresh copy, so
 * nothing of one customer is there for the next.
 */
let readyProfile: string | null = null;

async function profileToCopy(program: string): Promise<string> {
  if (readyProfile && fs.existsSync(readyProfile)) return readyProfile;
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
  throw new ServiceUnavailableException(
    'এখন Word ফাইল নেওয়া যাচ্ছে না। PDF হিসেবে সেভ করে আবার দিন।');
}

async function convert(program: string, bytes: Buffer, kind: 'doc' | 'docx'): Promise<Buffer> {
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
      throw new BadRequestException(
        'এই Word ফাইলটি খোলা যায়নি। PDF হিসেবে সেভ করে আবার দিন।');
    }
    return pdf;
  } finally {
    // The customer's document must not stay behind.
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
      .catch((err: Error) => logger.warn(`Temporary files not removed: ${err.message}`));
  }
}

let last: Promise<unknown> = Promise.resolve();
let waiting = 0;

/** Called when the server starts, so the first customer need not wait. */
export function warmUpWordConverter(): void {
  const program = findConverter();
  if (!program) {
    logger.warn('LibreOffice not found: Word files are refused, customers are asked for a PDF');
    return;
  }
  last = last.then(() => profileToCopy(program)).catch(() => null);
}

export async function wordToPdf(bytes: Buffer): Promise<Buffer> {
  const kind = wordKind(bytes);
  if (!kind) {
    throw new BadRequestException(
      'এটি ঠিক Word ফাইল নয়, অথবা পাসওয়ার্ড দেওয়া। PDF হিসেবে সেভ করে আবার দিন।');
  }
  const program = findConverter();
  if (!program) {
    throw new ServiceUnavailableException(
      'এখানে Word ফাইল নেওয়া যাচ্ছে না। PDF হিসেবে সেভ করে আবার দিন।');
  }
  if (waiting >= MAX_WAITING) {
    throw new ServiceUnavailableException('এখন অনেক ফাইল লাইনে আছে। একটু পরে আবার দিন।');
  }
  waiting += 1;
  const run = last.then(() => convert(program, bytes, kind));
  last = run.catch(() => null);
  try {
    return await run;
  } finally {
    waiting -= 1;
  }
}
