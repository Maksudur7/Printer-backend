import * as path from 'path';

/**
 * Converts any local filesystem path to a POSIX-compliant relative storage path
 * for cross-platform database consistency (no Windows backslashes in DB).
 */
export function toStorageRelativePath(fullPath: string): string {
  const uploadsBase = path.resolve(process.cwd(), 'uploads');
  const relative = path.relative(uploadsBase, fullPath);
  return 'uploads/' + relative.split(path.sep).join('/');
}

/**
 * Resolves a POSIX relative path from the database to an absolute filesystem path.
 */
export function toStorageAbsolutePath(dbRelativePath: string): string {
  const cleanPath = dbRelativePath.replace(/^\/+/, '');
  // Normalize if path already starts with uploads/
  const normalized = cleanPath.startsWith('uploads/') ? cleanPath.slice(8) : cleanPath;
  return path.resolve(process.cwd(), 'uploads', ...normalized.split('/'));
}
