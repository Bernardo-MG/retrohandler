import { randomUUID } from 'node:crypto';
import { closeSync, lstatSync, mkdirSync, openSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { LaunchBoxGame, LaunchBoxMatch, LaunchBoxRepository } from './launchbox-repository';
import { LaunchBoxTitleMatcher, type LaunchBoxCandidate } from './launchbox-title-matcher';
import type { SystemCatalogue } from '../../../systems';
import {
  DatabaseConnection,
  QueryRegistry,
  type DatabaseFactory,
  type QueryExecutor
} from '../../../components/sqlite';

type MappingSource = () => Readonly<Record<string, readonly string[]>>;
type CatalogueImport = { connection: DatabaseConnection; file: string };

const SCHEMA_VERSION = 2;
const SIDECAR_SUFFIXES = ['-wal', '-shm', '-journal'] as const;

/** Owns the independently stored LaunchBox catalogue. */
export class SqliteLaunchBoxRepository implements LaunchBoxRepository {
  private importing: CatalogueImport | null = null;

  constructor(
    private readonly filePath: string,
    private readonly catalogue: () => SystemCatalogue,
    private readonly mappings?: MappingSource,
    private readonly createDatabase?: DatabaseFactory
  ) {}

  /** Stage imports separately so a failed parse cannot discard the previous catalogue. */
  public beginLaunchBoxImport(): void {
    if (this.importing !== null) {
      throw new Error('LaunchBox import already in progress.');
    }
    this.checkCatalogueFile(this.filePath);
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    const file = `${this.filePath}.${randomUUID()}.tmp`;
    writeFileSync(file, '', { flag: 'wx' });
    try {
      const connection = DatabaseConnection.open(file, this.createRegistry(), this.createDatabase, 'delete');
      this.importing = { connection, file };
      const executor = DatabaseConnection.executorFor(connection);
      executor.transaction(() => {
        executor.executeBatch('launchbox.create');
        executor.setUserVersion(SCHEMA_VERSION);
      });
      // A single transaction avoids a disk sync for every imported record.
      executor.executeBatch('launchbox.beginImport');
    } catch (error) {
      if (this.importing !== null) {
        this.abortLaunchBoxImport();
      } else {
        this.removeTemporary(file);
      }
      throw error;
    }
  }

  public addLaunchBoxGame(game: LaunchBoxGame): void {
    DatabaseConnection.executorFor(this.requireImport().connection).execute(
      'launchbox.insertGame',
      game.id,
      game.title,
      game.platform,
      game.released,
      game.description,
      game.developer,
      game.publisher,
      game.genre,
      LaunchBoxTitleMatcher.normalizeTitle(game.title)
    );
  }

  public finishLaunchBoxImport(): number {
    const { connection, file } = this.requireImport();
    try {
      const executor = DatabaseConnection.executorFor(connection);
      const count = executor.findRequired<{ n: number }>('launchbox.countGames').n;
      if (!count) {
        throw new Error('LaunchBox XML contains no usable game records.');
      }
      executor.executeBatch('launchbox.commitImport');
      const integrity = executor.findAll<{ quick_check: string }>('launchbox.checkIntegrity');
      if (integrity.length !== 1 || integrity[0].quick_check !== 'ok') {
        throw new Error('LaunchBox catalogue integrity check failed.');
      }
      this.importing = null;
      connection.close();
      // Both files are in the same directory. Never unlink the live catalogue before replacement.
      if (!this.checkCatalogueFile(file)) {
        throw new Error('Temporary LaunchBox catalogue is missing.');
      }
      this.assertStandalone(file);
      this.checkCatalogueFile(this.filePath);
      renameSync(file, this.filePath);
      return count;
    } catch (error) {
      if (this.importing !== null) {
        this.abortLaunchBoxImport();
      } else {
        this.removeTemporary(file);
      }
      throw error;
    }
  }

  public abortLaunchBoxImport(): void {
    const importing = this.importing;
    if (importing === null) {
      return;
    }
    this.importing = null;
    try {
      importing.connection.close();
    } finally {
      this.removeTemporary(importing.file);
    }
  }

  public searchLaunchBox(term: string, platform: string): LaunchBoxMatch[] {
    const matcher = new LaunchBoxTitleMatcher({ title: term, platform }, this.catalogue(), this.mappings?.());
    const normalized = matcher.normalizedTitle;
    if (!normalized || normalized.length > 160) {
      throw new Error('Invalid LaunchBox search.');
    }
    // Prefix search uses the index; limit candidate work before ranking by platform.
    const escaped = normalized.replace(/[!%_]/g, (c) => `!${c}`);
    return this.read([], (executor) =>
      matcher.rank(executor.findAll<LaunchBoxCandidate>('launchbox.search', normalized, `${escaped}%`))
    );
  }

  public getLaunchBoxGame(id: number): LaunchBoxGame | null {
    return this.read(null, (executor) => executor.findOne<LaunchBoxGame>('launchbox.getGame', id));
  }

  private read<T>(missing: T, operation: (executor: QueryExecutor) => T): T {
    if (!this.checkCatalogueFile(this.filePath)) {
      return missing;
    }
    this.assertStandalone(this.filePath);
    const connection = DatabaseConnection.open(
      this.filePath,
      this.createRegistry(),
      this.createDatabase,
      'readonly'
    );
    try {
      const executor = DatabaseConnection.executorFor(connection);
      const { user_version: version } = executor.findRequired<{ user_version: number }>(
        'launchbox.readVersion'
      );
      const objects = new Set(
        executor.findAll<{ name: string }>('launchbox.inspectObjects').map(({ name }) => name)
      );
      if (
        version !== SCHEMA_VERSION ||
        objects.size !== 2 ||
        !['games', 'games_lookup'].every((name) => objects.has(name))
      ) {
        throw new Error('Unsupported LaunchBox catalogue schema. Import the catalogue again.');
      }
      return operation(executor);
    } finally {
      connection.close();
    }
  }

  private requireImport(): CatalogueImport {
    if (this.importing === null) {
      throw new Error('No LaunchBox import in progress.');
    }
    return this.importing;
  }

  /** A catalogue may be absent, but it must never be accompanied by a live or stale journal. */
  private checkCatalogueFile(file: string): boolean {
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (
      (info && !info.isFile()) ||
      SIDECAR_SUFFIXES.some((suffix) => lstatSync(`${file}${suffix}`, { throwIfNoEntry: false }))
    ) {
      throw new Error(
        `LaunchBox catalogue cannot be accessed safely: ${file}. ` +
          'Close other readers and check SQLite sidecar files before retrying.'
      );
    }
    return info !== undefined;
  }

  /** A read-only SQLite open of a WAL database can create sidecars, even after a clean shutdown. */
  private assertStandalone(file: string): void {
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
        throw new Error('Unsupported LaunchBox catalogue format. Import the catalogue again.');
      }
    } finally {
      closeSync(handle);
    }
  }

  private removeTemporary(file: string): void {
    rmSync(file, { force: true });
    for (const suffix of SIDECAR_SUFFIXES) {
      rmSync(`${file}${suffix}`, { force: true });
    }
  }

  private createRegistry(): QueryRegistry {
    const registry = new QueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'queries.sql'));
    registry.load('launchbox', path.join(__dirname, 'sql', 'schema.sql'));
    return registry;
  }
}
