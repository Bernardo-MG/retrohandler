import { closeSync, lstatSync, openSync, readSync } from 'node:fs';
import path from 'node:path';
import { resolveSafeDirectorySync } from '../../../components/filesystem/paths';

export const LAUNCHBOX_SCHEMA_VERSION = 4;
export const LAUNCHBOX_SIDECAR_SUFFIXES = ['-wal', '-shm', '-journal'] as const;

/** A catalogue may be absent, but it must never be accompanied by a live or stale journal. */
export function checkCatalogueFile(file: string): boolean {
  resolveSafeDirectorySync(path.dirname(file));
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (
    (info && !info.isFile()) ||
    LAUNCHBOX_SIDECAR_SUFFIXES.some((suffix) => lstatSync(`${file}${suffix}`, { throwIfNoEntry: false }))
  ) {
    throw new Error(
      `LaunchBox catalogue cannot be accessed safely: ${file}. ` +
        'Close other readers and check SQLite sidecar files before retrying.'
    );
  }
  return info !== undefined;
}

/** A read-only SQLite open of a WAL database can create sidecars, even after a clean shutdown. */
export function assertStandaloneCatalogue(file: string): void {
  if (readCatalogueFormat(file) !== 'standalone') {
    throw new Error('Unsupported LaunchBox catalogue format. Refresh the catalogue.');
  }
}

export function readCatalogueFormat(file: string): 'standalone' | 'wal' | 'invalid' {
  const handle = openSync(file, 'r');
  try {
    const header = Buffer.alloc(20);
    if (
      readSync(handle, header, 0, header.length, 0) !== header.length ||
      header.toString('utf8', 0, 16) !== 'SQLite format 3\0'
    ) {
      return 'invalid';
    }
    // SQLite header bytes 18 and 19 identify rollback-journal format (1) or WAL (2).
    if (header[18] === 1 && header[19] === 1) {
      return 'standalone';
    }
    return header[18] === 2 && header[19] === 2 ? 'wal' : 'invalid';
  } finally {
    closeSync(handle);
  }
}
