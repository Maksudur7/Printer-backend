/**
 * Admin template-asset upload validation + sanitization.
 * Accepts Figma/Canva-style exports: PNG, JPG, PDF, SVG, HTML, JSON.
 * Type is decided by magic bytes / content sniffing, never by the
 * client-claimed mimetype alone; the filename extension must agree.
 */

export type TemplateAssetKind = 'png' | 'jpg' | 'pdf' | 'svg' | 'html' | 'json';

export const TEMPLATE_ASSET_MAX_BYTES = 20 * 1024 * 1024; // 20 MB
export const TEMPLATE_ASSET_TEXT_MAX_BYTES = 2 * 1024 * 1024; // svg/html/json

const EXT_KIND: Record<string, TemplateAssetKind> = {
  png: 'png',
  jpg: 'jpg',
  jpeg: 'jpg',
  pdf: 'pdf',
  svg: 'svg',
  html: 'html',
  htm: 'html',
  json: 'json',
};

export const ASSET_CONTENT_TYPES: Record<TemplateAssetKind, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  pdf: 'application/pdf',
  svg: 'image/svg+xml',
  html: 'text/html',
  json: 'application/json',
};

export function assetKindFromName(name: string): TemplateAssetKind | null {
  const ext =
    String(name || '')
      .split('.')
      .pop()
      ?.toLowerCase() || '';
  return EXT_KIND[ext] ?? null;
}

/** Sniff the real kind from content; null when unrecognised. */
export function sniffAssetKind(buffer: Buffer): TemplateAssetKind | null {
  if (!buffer?.length) return null;
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  )
    return 'png';
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  )
    return 'jpg';
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  const text = buffer.subarray(0, 65536).toString('utf8').replace(/^\uFEFF/, '');
  const trimmed = text.trimStart();
  if (
    /^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(trimmed) ||
    (/<svg[\s>]/i.test(trimmed.slice(0, 4096)) &&
      !/<html[\s>]/i.test(trimmed.slice(0, 4096)))
  )
    return 'svg';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(buffer.toString('utf8'));
      return 'json';
    } catch {
      return null;
    }
  }
  if (
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    /<(div|section|table|p|span|body|head)[\s>]/i.test(trimmed.slice(0, 4096))
  )
    return 'html';
  return null;
}

export interface AssetValidation {
  kind: TemplateAssetKind;
  /** Text content for svg/html/json (already size-checked). */
  text?: string;
  json?: unknown;
}

/** Validate an uploaded asset; throws Error with a client-safe message. */
export function validateTemplateAsset(
  file: { originalname?: string; buffer?: Buffer; size?: number } | undefined,
): AssetValidation {
  if (!file?.buffer?.length)
    throw new Error('Template file is required (field "file")');
  const size = file.buffer.length;
  if (size > TEMPLATE_ASSET_MAX_BYTES) {
    throw new Error('Template file is too large (max 20MB)');
  }
  const byName = assetKindFromName(file.originalname || '');
  if (!byName) {
    throw new Error(
      'Only PNG, JPG, PDF, SVG, HTML or JSON template files are accepted',
    );
  }
  const kind = sniffAssetKind(file.buffer);
  if (!kind || kind !== byName) {
    throw new Error(
      `File content does not match a valid ${byName.toUpperCase()} file`,
    );
  }
  if (kind === 'svg' || kind === 'html' || kind === 'json') {
    if (size > TEMPLATE_ASSET_TEXT_MAX_BYTES) {
      throw new Error(`${kind.toUpperCase()} template is too large (max 2MB)`);
    }
    const text = file.buffer.toString('utf8');
    if (kind === 'json') return { kind, text, json: JSON.parse(text) };
    return { kind, text };
  }
  return { kind };
}

const DANGEROUS_TAGS =
  'script|iframe|object|embed|form|link|meta|base|foreignObject|title|noscript|template|audio|video|source|track';

/**
 * Strip active content from uploaded HTML/SVG before it is stored and
 * later rendered/printed: script-like tags, event handlers, and
 * javascript:/data:text/html URLs. This is a conservative allowlist-
 * style scrub for admin uploads, not a general-purpose HTML sanitizer
 * for untrusted public input.
 */
export function sanitizeTemplateMarkup(markup: string): string {
  let out = String(markup ?? '');
  out = out.replace(/<!--[\s\S]*?-->/g, '');
  out = out.replace(
    new RegExp(`<(${DANGEROUS_TAGS})\\b[^>]*>[\\s\\S]*?</\\1\\s*>`, 'gi'),
    '',
  );
  out = out.replace(new RegExp(`<(${DANGEROUS_TAGS})\\b[^>]*/>`, 'gi'), '');
  out = out.replace(new RegExp(`<(${DANGEROUS_TAGS})\\b[^>]*>`, 'gi'), '');
  // Event handlers + srcdoc.
  out = out.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  out = out.replace(/\ssrcdoc\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Dangerous URL schemes in href/src/xlink:href/action/formaction.
  out = out.replace(
    /\s(href|src|xlink:href|action|formaction)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (m, attr, _q, dq, sq, bare) => {
      const value = String(dq ?? sq ?? bare ?? '')
        .trim()
        .toLowerCase();
      if (
        value.startsWith('javascript:') ||
        value.startsWith('vbscript:') ||
        value.startsWith('data:text/html') ||
        value.startsWith('data:image/svg+xml')
      )
        return '';
      return m;
    },
  );
  // Inline styles with scriptable CSS.
  out = out.replace(
    /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi,
    (m, _q, dq, sq) => {
      const value = String(dq ?? sq ?? '').toLowerCase();
      return /expression\s*\(|javascript:|vbscript:|-moz-binding/.test(value)
        ? ''
        : m;
    },
  );
  // <style> blocks: drop @import / expression / javascript: URLs.
  out = out.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, css) => {
    const clean = String(css)
      .replace(/@import[^;]+;/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, '')
      .replace(
        /url\(\s*['"]?\s*(javascript:|vbscript:|data:text\/html)[^)]*\)/gi,
        '',
      );
    return `<style>${clean}</style>`;
  });
  return out;
}

/** Extract body fragment + style from a full HTML document export. */
export function extractHtmlFragment(html: string): {
  body: string;
  style: string;
} {
  const styles: string[] = [];
  let body = String(html ?? '');
  body = body.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, css) => {
    styles.push(String(css));
    return '';
  });
  const bodyMatch = body.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i);
  if (bodyMatch) body = bodyMatch[1];
  else {
    body = body
      .replace(/<!doctype[^>]*>/gi, '')
      .replace(/<\/?html\b[^>]*>/gi, '')
      .replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, '');
  }
  return { body: body.trim(), style: styles.join('\n').trim() };
}
