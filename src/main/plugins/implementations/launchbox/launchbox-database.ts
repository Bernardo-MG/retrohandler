import { randomUUID } from 'node:crypto';
import {
  closeSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  type Stats
} from 'node:fs';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { resolveSafeDirectorySync } from '../../../components/filesystem/paths';
import { DirectoryIdentity } from '../../../components/filesystem/directory-identity';
import { RegularFileIdentity } from '../../../components/filesystem/regular-file-identity';
import {
  DatabaseConnection,
  SqlQueryRegistry,
  UnsupportedJournalModeError,
  type DatabaseFactory,
  type QueryExecutor
} from '../../../components/sqlite';
import { throwIfCancelled } from '../../../components/cancellation';
import type { CatalogueOperationControl } from '../../capabilities';
import type { LaunchBoxGame, LaunchBoxRefreshInfo, LaunchBoxValidator } from './launchbox-types';
import type { MetadataCatalogueStatus } from '../../../../contracts/plugins/metadata-catalogue';
import type { MetadataCandidate } from '../../../../contracts/plugins/metadata';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import { launchBoxConfiguration } from './launchbox-configuration';

const LAUNCHBOX_SCHEMA_VERSION = 4;
const LAUNCHBOX_SIDECAR_SUFFIXES = ['-wal', '-shm', '-journal'] as const;

type CatalogueAccess =
  | { status: 'available'; connection: DatabaseConnection }
  | { status: 'missing' | 'incompatible'; message: string };

type LaunchBoxMatch = Omit<MetadataCandidate, 'id'> & { id: number };
type MappingSource = () => Readonly<Record<string, readonly string[]>>;

// Only names produced by randomUUID(), including SQLite's temporary sidecars.
const TEMPORARY_SUFFIX = new RegExp(
  `^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\\.tmp(?:${LAUNCHBOX_SIDECAR_SUFFIXES.join('|')})?$`
);

/** Owns the published catalogue and builds replacements using independent connections. */
export class LaunchBoxDatabase {

  private readonly readRegistry: SqlQueryRegistry;
  private readonly writeRegistry: SqlQueryRegistry;

  private writing = false;

  /** Construct while the application exclusively owns the catalogue directory. */
  constructor(
    private readonly filePath: string,
    private readonly createDatabase?: DatabaseFactory,
    private readonly catalogue: () => SystemCatalogue = createDefaultSystemCatalogue,
    private readonly mappings: MappingSource = () => launchBoxConfiguration.defaults
  ) {
    this.readRegistry = this.createReadRegistry();
    this.writeRegistry = this.createWriteRegistry();
    try {
      this.cleanupAbandonedFiles();
    } catch (error) {
      console.warn('LaunchBox abandoned catalogue cleanup failed.', error);
    }
  }

  // Lifecycle hooks

  private open(): CatalogueAccess {
    if (!this.checkCatalogueFile(this.filePath)) {
      return { status: 'missing', message: 'LaunchBox catalogue is missing. Refresh the catalogue.' };
    }
    const connection = DatabaseConnection.open(
      this.filePath,
      this.readRegistry,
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

  // Data loading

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

  // Public methods

  public clearCatalogue(): boolean {
    if (this.writing) {
      throw new Error('LaunchBox import already in progress.');
    }
    if (!this.checkCatalogueFile(this.filePath)) {
      return false;
    }
    const directory = DirectoryIdentity.observe(path.dirname(this.filePath));
    const file = path.join(directory.canonical, path.basename(this.filePath));
    const identity = lstatSync(file);
    directory.assertUnchanged();
    this.checkCatalogueFile(file);
    RegularFileIdentity.assertOwnedSync(file, identity);
    rmSync(file);
    return true;
  }

  public getCatalogueBytes(): number | null {
    try {
      resolveSafeDirectorySync(path.dirname(this.filePath));
      let bytes = 0;
      for (const suffix of ['', ...LAUNCHBOX_SIDECAR_SUFFIXES]) {
        const info = lstatSync(`${this.filePath}${suffix}`, { throwIfNoEntry: false });
        if (info && !info.isFile()) {
          return null;
        }
        bytes += info?.size ?? 0;
      }
      return bytes;
    } catch {
      return null;
    }
  }

  public getCatalogueStatus(): MetadataCatalogueStatus {
    try {
      const access = this.open();
      if (access.status === 'available') {
        access.connection.close();
      }
      return access.status;
    } catch (error) {
      return error instanceof UnsupportedJournalModeError ? 'incompatible' : 'invalid';
    }
  }

  public getGame(id: number): LaunchBoxGame | null {
    return this.read((executor) => executor.findOne<LaunchBoxGame>('launchbox.getGame', id));
  }

  public search(term: string, platform: string, exact = false): LaunchBoxMatch[] {
    const criteria = this.searchCriteria(term, platform);
    if (!criteria.title || criteria.title.length > 160) {
      throw new Error('Invalid LaunchBox search.');
    }
    if (exact) {
      return this.read((executor) =>
        executor.findAll<LaunchBoxMatch>(
          'launchbox.searchExact',
          criteria.title,
          JSON.stringify(criteria.platforms)
        )
      );
    }
    const escaped = criteria.title.replace(/[!%_]/g, (c) => `!${c}`);
    return this.read((executor) =>
      executor.findAll<LaunchBoxMatch>(
        'launchbox.search',
        `${escaped}%`,
        criteria.title,
        JSON.stringify(criteria.platforms)
      )
    );
  }

  public async write(
    games: AsyncIterable<LaunchBoxGame> | Iterable<LaunchBoxGame>,
    control: CatalogueOperationControl,
    validator: LaunchBoxValidator | null = null
  ): Promise<number> {
    throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
    if (this.writing) {
      throw new Error('LaunchBox import already in progress.');
    }
    this.writing = true;
    try {
      this.checkCatalogueFile(this.filePath);
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      const directory = DirectoryIdentity.observe(path.dirname(this.filePath));
      const destination = path.join(directory.canonical, path.basename(this.filePath));
      const file = `${destination}.${randomUUID()}.tmp`;
      const fd = openSync(file, 'wx', 0o600);
      let identity: Stats;
      try {
        identity = fstatSync(fd);
      } finally {
        closeSync(fd);
      }
      let published = false;
      try {
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(file, identity);
        const count = await this.build(file, games, control, validator);
        // Observe queued cancellation before publishing, even if integrity checking blocked the loop.
        await setImmediate();
        throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(file, identity);
        if (!this.checkCatalogueFile(file)) {
          throw new Error('Temporary LaunchBox catalogue is missing.');
        }
        this.checkCatalogueFile(destination);
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(file, identity);
        renameSync(file, destination);
        published = true;
        return count;
      } finally {
        // Never remove a temporary filename from a directory that no longer belongs to this import.
        if (!published) {
          directory.assertUnchanged();
          // SQLite normally removes its own journals on close. Leave unexpected sidecars
          // and their database for exclusive startup recovery rather than unlink unknown files.
          if (
            RegularFileIdentity.assertOwnedSync(file, identity, true) &&
            LAUNCHBOX_SIDECAR_SUFFIXES.every(
              (suffix) => !lstatSync(`${file}${suffix}`, { throwIfNoEntry: false })
            )
          ) {
            rmSync(file, { force: true });
          }
        }
      }
    } finally {
      this.writing = false;
    }
  }

  // Private methods

  private async build(
    file: string,
    games: AsyncIterable<LaunchBoxGame> | Iterable<LaunchBoxGame>,
    control: CatalogueOperationControl,
    validator: LaunchBoxValidator | null
  ): Promise<number> {
    const connection = DatabaseConnection.open(file, this.writeRegistry, this.createDatabase, 'delete');
    try {
      const executor = connection.executor;
      executor.transaction(() => {
        executor.executeBatch('launchbox.create');
        executor.setUserVersion(LAUNCHBOX_SCHEMA_VERSION);
      });
      executor.executeBatch('launchbox.beginImport');
      let processed = 0;
      const reportProgress = () =>
        control.reportProgress({ phase: 'import', processed, total: null, unit: 'records' });
      for await (const game of games) {
        throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
        executor.execute(
          'launchbox.insertGame',
          game.id,
          game.title,
          game.platform,
          game.released,
          game.description,
          game.developer,
          game.publisher,
          game.genre
        );
        processed++;
        if (processed % 500 === 0) {
          reportProgress();
          // Async iterables can resolve entirely through microtasks. Let IPC and timers run.
          await setImmediate();
          throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
        }
      }
      const count = executor.findRequired<{ n: number }>('launchbox.countGames').n;
      if (!count) {
        throw new Error('No LaunchBox games found: no usable game records.');
      }
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      reportProgress();
      await setImmediate();
      throwIfCancelled(control.signal, 'LaunchBox import cancelled.');
      executor.execute(
        'launchbox.saveRefreshInfo',
        count,
        validator?.url ?? null,
        validator?.etag ?? null,
        validator?.lastModified ?? null
      );
      executor.executeBatch('launchbox.commitImport');
      const integrity = executor.findAll<{ quick_check: string }>('launchbox.checkIntegrity');
      if (integrity.length !== 1 || integrity[0].quick_check !== 'ok') {
        throw new Error('LaunchBox catalogue integrity check failed.');
      }
      return count;
    } finally {
      connection.close();
    }
  }

  /** A catalogue may be absent, but it must never be accompanied by a live or stale journal. */
  private checkCatalogueFile(file: string): boolean {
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

  private cleanupAbandonedFiles(): void {
    const directory = resolveSafeDirectorySync(path.dirname(this.filePath));
    if (!lstatSync(directory, { throwIfNoEntry: false })) {
      return;
    }
    const prefix = `${path.basename(this.filePath)}.`;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (
        entry.isFile() &&
        entry.name.startsWith(prefix) &&
        TEMPORARY_SUFFIX.test(entry.name.slice(prefix.length))
      ) {
        const file = path.join(resolveSafeDirectorySync(directory), entry.name);
        if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
          rmSync(file, { force: true });
        }
      }
    }
  }

  private createReadRegistry(): SqlQueryRegistry {
    const registry = new SqlQueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'read.sql'));
    return registry;
  }

  private createWriteRegistry(): SqlQueryRegistry {
    const registry = new SqlQueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'write.sql'));
    registry.load('launchbox', path.join(__dirname, 'sql', 'schema.sql'));
    return registry;
  }

  private read<T>(operation: (executor: QueryExecutor) => T): T {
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

  private searchCriteria(title: string, platform: string): { title: string; platforms: readonly string[] } {
    const id = this.catalogue().lookup(platform)?.id;
    const mappings = this.mappings();
    const configured = id && Object.hasOwn(mappings, id) ? (mappings[id] ?? []) : [];
    return {
      title: title.trim(),
      platforms: Array.from(new Set([platform, ...configured].map((name) => name.trim()).filter(Boolean)))
    };
  }

}
