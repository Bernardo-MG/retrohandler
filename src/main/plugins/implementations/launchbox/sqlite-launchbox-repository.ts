import { statSync } from 'node:fs';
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

const SCHEMA_VERSION = 1;

/** Owns the independently stored LaunchBox catalogue. */
export class SqliteLaunchBoxRepository implements LaunchBoxRepository {
  private importing: DatabaseConnection | null = null;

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
    const connection = this.open();
    try {
      DatabaseConnection.executorFor(connection).execute('launchbox.clearStaging');
      this.importing = connection;
    } catch (error) {
      connection.close();
      throw error;
    }
  }

  public addLaunchBoxGame(game: LaunchBoxGame): void {
    this.importExecutor().execute(
      'launchbox.insertStagingGame',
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
    const executor = this.importExecutor();
    const count = executor.transaction(() => {
      const count = executor.findRequired<{ n: number }>('launchbox.countStaging').n;
      if (!count) {
        throw new Error('LaunchBox XML contains no usable game records.');
      }
      executor.executeBatch('launchbox.publishStaging');
      return count;
    });
    this.closeImport();
    return count;
  }

  public abortLaunchBoxImport(): void {
    if (this.importing === null) {
      return;
    }
    try {
      this.importExecutor().execute('launchbox.clearStaging');
    } finally {
      this.closeImport();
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
    if (this.importing !== null) {
      return operation(DatabaseConnection.executorFor(this.importing));
    }
    if (!statSync(this.filePath, { throwIfNoEntry: false })) {
      return missing;
    }
    const connection = this.open();
    try {
      return operation(DatabaseConnection.executorFor(connection));
    } finally {
      connection.close();
    }
  }

  private importExecutor(): QueryExecutor {
    if (this.importing === null) {
      throw new Error('No LaunchBox import in progress.');
    }
    return DatabaseConnection.executorFor(this.importing);
  }

  private closeImport(): void {
    const connection = this.importing;
    this.importing = null;
    connection?.close();
  }

  private open(): DatabaseConnection {
    const registry = new QueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'queries.sql'));
    registry.load('launchbox', path.join(__dirname, 'sql', 'schema.sql'));
    const connection = DatabaseConnection.open(this.filePath, registry, this.createDatabase);
    try {
      const executor = DatabaseConnection.executorFor(connection);
      executor.transaction(() => {
        const { user_version: version } = executor.findRequired<{ user_version: number }>(
          'launchbox.readVersion'
        );
        const objects = new Set(
          executor.findAll<{ name: string }>('launchbox.inspectObjects').map(({ name }) => name)
        );
        if (
          version === SCHEMA_VERSION &&
          objects.size === 3 &&
          ['launchbox_games', 'launchbox_staging', 'launchbox_lookup'].every((name) => objects.has(name))
        ) {
          return;
        }
        if (version !== 0 || objects.size !== 0) {
          throw new Error(
            'Unsupported LaunchBox catalogue schema. Remove the catalogue file and import it again.'
          );
        }
        executor.executeBatch('launchbox.create');
        executor.setUserVersion(SCHEMA_VERSION);
      });
      return connection;
    } catch (error) {
      connection.close();
      throw error;
    }
  }
}
