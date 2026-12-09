import { closeSync, lstatSync, openSync, readSync } from 'node:fs';

export const LAUNCHBOX_SCHEMA_VERSION = 3;
export const LAUNCHBOX_SIDECAR_SUFFIXES = ['-wal', '-shm', '-journal'] as const;

/** File format and safety rules shared by catalogue readers and writers. */
export class LaunchBoxStorage {
  /** A catalogue may be absent, but it must never be accompanied by a live or stale journal. */
  public static checkCatalogueFile(file: string): boolean {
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
  public static assertStandalone(file: string): void {
    const handle = openSync(file, 'r');
    try {
      const header = Buffer.alloc(20);
      // SQLite header bytes 18 and 19 must both identify rollback-journal format (1), not WAL (2).
      if (
        readSync(handle, header, 0, header.length, 0) !== header.length ||
        header.toString('utf8', 0, 16) !== 'SQLite format 3\0' ||
        header[18] !== 1 ||
        header[19] !== 1
      ) {
        throw new Error('Unsupported LaunchBox catalogue format. Refresh the catalogue.');
      }
    } finally {
      closeSync(handle);
    }
  }
}
