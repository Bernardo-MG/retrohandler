import { closeSync, lstatSync, openSync, readSync } from 'node:fs';
import path from 'node:path';
import { resolveSafeDirectorySync } from '../../../components/filesystem/paths';
import type { MetadataCatalogueStatus } from '../../../../contracts/plugins/metadata-catalogue';
import {
  DatabaseConnection,
  QueryRegistry,
  type DatabaseFactory,
  type QueryExecutor
} from '../../../components/sqlite';
import type { LaunchBoxRefreshInfo } from './launchbox-refresh-info';

export const LAUNCHBOX_SCHEMA_VERSION = 4;
export const LAUNCHBOX_SIDECAR_SUFFIXES = ['-wal', '-shm', '-journal'] as const;

type CatalogueAccess =
  | { status: 'available'; connection: DatabaseConnection }
  | { status: 'missing' | 'incompatible'; message: string };

/** Owns published catalogue access and file safety rules shared with the writer. */
export class LaunchBoxStorage {
  private registry?: QueryRegistry;

  constructor(
    private readonly filePath: string,
    private readonly createDatabase?: DatabaseFactory
  ) {}

  public status(): MetadataCatalogueStatus {
    try {
      const access = this.open();
      if (access.status === 'available') {
        access.connection.close();
      }
      return access.status;
    } catch {
      return 'invalid';
    }
  }

  /** Validators are usable only when the corresponding published database is readable. */
  public refreshInfo(): LaunchBoxRefreshInfo | null {
    try {
      return this.read((executor) => {
        const { count, url, etag, lastModified } = executor.findRequired<{
          count: number;
          url: string | null;
          etag: string | null;
          lastModified: string | null;
        }>('launchbox.refreshInfo');
        return { count, validator: url === null ? null : { url, etag, lastModified } };
      });
    } catch {
      return null;
    }
  }

  public read<T>(operation: (executor: QueryExecutor) => T): T {
    const access = this.open();
    if (access.status !== 'available') {
      throw new Error(access.message);
    }
    try {
      return operation(DatabaseConnection.executorFor(access.connection));
    } finally {
      access.connection.close();
    }
  }

  private open(): CatalogueAccess {
    if (!LaunchBoxStorage.checkCatalogueFile(this.filePath)) {
      return { status: 'missing', message: 'LaunchBox catalogue is missing. Refresh the catalogue.' };
    }
    const format = LaunchBoxStorage.readFormat(this.filePath);
    if (format === 'wal') {
      return {
        status: 'incompatible',
        message: 'Unsupported LaunchBox catalogue format. Refresh the catalogue.'
      };
    }
    if (format !== 'standalone') {
      throw new Error('Unsupported LaunchBox catalogue format. Refresh the catalogue.');
    }
    const connection = DatabaseConnection.open(
      this.filePath,
      (this.registry ??= this.createRegistry()),
      this.createDatabase,
      'readonly'
    );
    let validated = false;
    try {
      const executor = DatabaseConnection.executorFor(connection);
      const { user_version: version } = executor.findRequired<{ user_version: number }>(
        'launchbox.readVersion'
      );
      if (version !== LAUNCHBOX_SCHEMA_VERSION) {
        return {
          status: 'incompatible',
          message: 'Unsupported LaunchBox catalogue schema. Refresh the catalogue.'
        };
      }
      const objects = executor.findAll<{ name: string; type: string; tbl_name: string }>(
        'launchbox.inspectObjects'
      );
      if (
        objects.length !== 3 ||
        !objects.some(
          ({ name, type, tbl_name }) =>
            name === 'refresh_info' && type === 'table' && tbl_name === 'refresh_info'
        ) ||
        !objects.some(
          ({ name, type, tbl_name }) => name === 'games' && type === 'table' && tbl_name === 'games'
        ) ||
        !objects.some(
          ({ name, type, tbl_name }) => name === 'games_lookup' && type === 'index' && tbl_name === 'games'
        )
      ) {
        throw new Error('Invalid LaunchBox catalogue schema. Refresh the catalogue.');
      }
      executor.findAll('launchbox.validateColumns');
      executor.findRequired('launchbox.refreshInfo');
      validated = true;
      return { status: 'available', connection };
    } finally {
      if (!validated) {
        connection.close();
      }
    }
  }

  private createRegistry(): QueryRegistry {
    const registry = new QueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'read.sql'));
    return registry;
  }

  /** A catalogue may be absent, but it must never be accompanied by a live or stale journal. */
  public static checkCatalogueFile(file: string): boolean {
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
  public static assertStandalone(file: string): void {
    if (this.readFormat(file) !== 'standalone') {
      throw new Error('Unsupported LaunchBox catalogue format. Refresh the catalogue.');
    }
  }

  private static readFormat(file: string): 'standalone' | 'wal' | 'invalid' {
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
}
