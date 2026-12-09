import path from 'node:path';
import type { MetadataCatalogueStatus } from '../../../../contracts/plugins/metadata-catalogue';
import {
  DatabaseConnection,
  SqlQueryRegistry,
  type DatabaseFactory,
  type QueryExecutor
} from '../../../components/sqlite';
import type { LaunchBoxRefreshInfo } from './launchbox-refresh-info';
import {
  checkCatalogueFile,
  readCatalogueFormat,
  LAUNCHBOX_SCHEMA_VERSION
} from './launchbox-catalogue-file';

type CatalogueAccess =
  | { status: 'available'; connection: DatabaseConnection }
  | { status: 'missing' | 'incompatible'; message: string };

/** Owns read-only access to the published catalogue, including schema validation. */
export class LaunchBoxStorage {
  private registry?: SqlQueryRegistry;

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
      return operation(access.connection.executor);
    } finally {
      access.connection.close();
    }
  }

  private open(): CatalogueAccess {
    if (!checkCatalogueFile(this.filePath)) {
      return { status: 'missing', message: 'LaunchBox catalogue is missing. Refresh the catalogue.' };
    }
    const format = readCatalogueFormat(this.filePath);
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
      const executor = connection.executor;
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

  private createRegistry(): SqlQueryRegistry {
    const registry = new SqlQueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'read.sql'));
    return registry;
  }
}
