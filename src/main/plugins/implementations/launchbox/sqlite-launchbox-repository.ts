import path from 'node:path';
import type { LaunchBoxGame } from './launchbox-game';
import type { LaunchBoxMatch, LaunchBoxRepository } from './launchbox-repository';
import { LaunchBoxSearch } from './launchbox-search';
import { LaunchBoxStorage, LAUNCHBOX_SCHEMA_VERSION } from './launchbox-storage';
import type { SystemCatalogue } from '../../../systems';
import {
  DatabaseConnection,
  QueryRegistry,
  type DatabaseFactory,
  type QueryExecutor
} from '../../../components/sqlite';

type MappingSource = () => Readonly<Record<string, readonly string[]>>;

/** Reads only the published LaunchBox catalogue. */
export class SqliteLaunchBoxRepository implements LaunchBoxRepository {
  private registry?: QueryRegistry;

  constructor(
    private readonly filePath: string,
    private readonly catalogue: () => SystemCatalogue,
    private readonly mappings?: MappingSource,
    private readonly createDatabase?: DatabaseFactory
  ) {}

  public search(term: string, platform: string): LaunchBoxMatch[] {
    const search = new LaunchBoxSearch({ title: term, platform }, this.catalogue(), this.mappings?.());
    const normalized = search.normalizedTitle;
    if (!normalized || normalized.length > 160) {
      throw new Error('Invalid LaunchBox search.');
    }
    const escaped = normalized.replace(/[!%_]/g, (c) => `!${c}`);
    return this.read([], (executor) =>
      executor.findAll<LaunchBoxMatch>(
        'launchbox.search',
        `${escaped}%`,
        normalized,
        JSON.stringify(search.normalizedPlatforms)
      )
    );
  }

  public getGame(id: number): LaunchBoxGame | null {
    return this.read(null, (executor) => executor.findOne<LaunchBoxGame>('launchbox.getGame', id));
  }

  private read<T>(missing: T, operation: (executor: QueryExecutor) => T): T {
    if (!LaunchBoxStorage.checkCatalogueFile(this.filePath)) {
      return missing;
    }
    LaunchBoxStorage.assertStandalone(this.filePath);
    const connection = DatabaseConnection.open(
      this.filePath,
      (this.registry ??= this.createRegistry()),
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
        version !== LAUNCHBOX_SCHEMA_VERSION ||
        objects.size !== 2 ||
        !['games', 'games_lookup'].every((name) => objects.has(name))
      ) {
        throw new Error('Unsupported LaunchBox catalogue schema. Refresh the catalogue.');
      }
      return operation(executor);
    } finally {
      connection.close();
    }
  }

  private createRegistry(): QueryRegistry {
    const registry = new QueryRegistry();
    registry.load('launchbox', path.join(__dirname, 'sql', 'read.sql'));
    return registry;
  }
}
