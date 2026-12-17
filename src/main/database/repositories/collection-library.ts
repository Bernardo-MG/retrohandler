import { isRomTarget } from '../../../contracts/library';
import { isSystemId } from '../../../contracts/system-id';
import { isIntegerInRange, isText } from '../../../contracts/validation';
import type { QueryExecutor } from '../../components/sqlite';
import type {
  CollectionCounts,
  CollectionLibraryPage,
  CollectionLibraryQuery,
  CollectionLibraryRecord,
  CollectionLibraryStatistics,
  CollectionSystemCounts,
  GameGroup
} from '../../../contracts/collection-library';
import type { CollectionLibraryReader } from '../../contracts/collection-library';
import { optionalMetadataText } from '../../contracts/metadata-values';

const NAMESPACE = 'collection-library';
const SORTS = {
  title: 'sortTitle',
  system: 'sortSystem',
  bytes: 'sortBytes'
} as const;

/** Browse logical releases and maintain their optional game relationships. */
export class SqliteCollectionLibraryRepository implements CollectionLibraryReader {
  constructor(private readonly executor: QueryExecutor) {}

  public queryLibrary(query: CollectionLibraryQuery): CollectionLibraryPage<CollectionLibraryRecord> {
    const { source, where, params, order, direction } = this.selection(query);
    const count = this.executor.queries.render(`${NAMESPACE}.count`, { source, where });
    const page = this.executor.queries.render(`${NAMESPACE}.page`, {
      source,
      where,
      order,
      direction,
      columns: this.executor.queries.sql(`${NAMESPACE}.columns`),
      details: this.executor.queries.sql(`${NAMESPACE}.details`),
      files: this.fileTotals()
    });
    return this.executor.transaction(() => ({
      total: this.executor.findRequired<{ total: number }>({ sql: count }, ...params).total,
      items: this.executor.findAll<CollectionLibraryRecord>(
        { sql: page },
        ...params,
        query.limit,
        query.offset
      )
    }));
  }

  public matchingRomIds(query: CollectionLibraryQuery): string[] {
    const { source, where, params, order, direction } = this.selection(query);
    const sql = this.executor.queries.render(`${NAMESPACE}.matchingIds`, {
      source,
      where,
      order,
      direction,
      files: query.sort === 'bytes' ? this.fileTotals() : ''
    });
    return this.executor.findAll<{ id: string }>({ sql }, ...params).map(({ id }) => id);
  }

  public findEntry(romId: string): CollectionLibraryRecord | null {
    const sql = this.executor.queries.render(`${NAMESPACE}.findEntry`, {
      source: this.executor.queries.sql(`${NAMESPACE}.source`),
      columns: this.executor.queries.sql(`${NAMESPACE}.columns`),
      details: this.executor.queries.sql(`${NAMESPACE}.details`),
      files: this.fileTotals('WHERE rom_id = ?')
    });
    return this.executor.findOne<CollectionLibraryRecord>({ sql }, romId, romId);
  }

  public statistics(): CollectionLibraryStatistics {
    const source = this.executor.queries.sql(`${NAMESPACE}.source`);
    const files = this.fileTotals();
    const totals = this.executor.queries.render(`${NAMESPACE}.statistics`, {
      source,
      files,
      system: '',
      grouping: ''
    });
    const systems = this.executor.queries.render(`${NAMESPACE}.statistics`, {
      source,
      files,
      system: 'r.system_id AS systemId,',
      grouping: 'GROUP BY r.system_id ORDER BY r.system_id'
    });
    return this.executor.transaction(() => ({
      total: this.executor.findRequired<CollectionCounts>({ sql: totals }),
      systems: this.executor.findAll<CollectionSystemCounts>({ sql: systems })
    }));
  }

  public listGames(): GameGroup[] {
    return this.executor.findAll<GameGroup>(`${NAMESPACE}.listGames`);
  }

  public createGame(title: string, romIds: readonly string[]): GameGroup {
    const name = this.gameTitle(title);
    const ids = this.romIds(romIds);
    return this.executor.transaction(() => {
      const { id } = this.executor.findRequired<{ id: number }>(`${NAMESPACE}.insertGame`, name);
      this.assign(id, ids);
      return this.requireGame(id);
    });
  }

  public renameGame(id: number, title: string): GameGroup {
    this.validateGameId(id);
    const name = this.gameTitle(title);
    return this.executor.transaction(() => {
      if (!this.executor.execute(`${NAMESPACE}.renameGame`, name, id)) {
        throw new Error('Game group not found.');
      }
      return this.requireGame(id);
    });
  }

  /** A null group removes the selected relationships without modifying ROM metadata or files. */
  public setGame(gameId: number | null, romIds: readonly string[]): number {
    const ids = this.romIds(romIds);
    if (gameId !== null) {
      this.validateGameId(gameId);
    }
    return this.executor.transaction(() => {
      if (gameId !== null) {
        this.requireGame(gameId);
      }
      this.assign(gameId, ids);
      return ids.length;
    });
  }

  /** System changes affect the logical release, not its physical inventory or fingerprints. */
  public assignSystem(systemId: string, romIds: readonly string[]): number {
    if (!isSystemId(systemId)) {
      throw new Error('Invalid system ID.');
    }
    const ids = this.romIds(romIds);
    return this.executor.transaction(() => {
      for (const id of ids) {
        if (!this.executor.execute(`${NAMESPACE}.assignSystem`, systemId, id)) {
          throw new Error(`ROM not found in the collection: ${id}`);
        }
      }
      return ids.length;
    });
  }

  /** The foreign key unsets membership; releases and their dependent records remain intact. */
  public removeGame(id: number): boolean {
    this.validateGameId(id);
    return this.executor.execute(`${NAMESPACE}.removeGame`, id) > 0;
  }

  private assign(gameId: number | null, ids: readonly string[]): void {
    for (const id of ids) {
      if (!this.executor.execute(`${NAMESPACE}.assignGame`, gameId, id)) {
        throw new Error(`ROM not found in the collection: ${id}`);
      }
    }
    this.executor.execute('collection.deleteUnusedGames');
  }

  private requireGame(id: number): GameGroup {
    const game = this.executor.findOne<GameGroup>(`${NAMESPACE}.findGame`, id);
    if (!game) {
      throw new Error('Game group not found.');
    }
    return game;
  }

  private gameTitle(title: string): string {
    const name = optionalMetadataText(title);
    if (!name) {
      throw new Error('Game title must not be empty.');
    }
    return name;
  }

  private romIds(romIds: readonly string[]): string[] {
    if (!Array.isArray(romIds) || !romIds.length) {
      throw new Error('Select at least one valid ROM.');
    }
    const ids = [...new Set(romIds)];
    if (ids.some((romId) => !isRomTarget({ romId }))) {
      throw new Error('Select at least one valid ROM.');
    }
    return ids;
  }

  private validateGameId(id: number): void {
    if (!isIntegerInRange(id, 1, Number.MAX_SAFE_INTEGER)) {
      throw new Error('Invalid game group ID.');
    }
  }

  private fileTotals(scope: '' | 'WHERE rom_id = ?' = ''): string {
    return this.executor.queries.render(`${NAMESPACE}.files`, { scope });
  }

  private selection(query: CollectionLibraryQuery): {
    source: string;
    where: string;
    params: unknown[];
    order: string;
    direction: 'ASC' | 'DESC';
  } {
    this.validateQuery(query);
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (query.systemId !== null) {
      clauses.push(this.executor.queries.sql(`${NAMESPACE}.filterSystem`));
      params.push(query.systemId);
    }
    if (query.gameId !== undefined) {
      clauses.push(this.executor.queries.sql(`${NAMESPACE}.filterGame`));
      params.push(query.gameId);
    }
    const search = query.search.trim();
    if (search) {
      clauses.push(this.executor.queries.sql(`${NAMESPACE}.filterSearch`));
      params.push(search, search, search, search);
    }
    for (const [value, filter] of [
      [query.genre, 'filterGenre'],
      [query.region, 'filterRegion'],
      [query.language, 'filterLanguage']
    ] as const) {
      if (value !== undefined && value !== null) {
        clauses.push(this.executor.queries.sql(`${NAMESPACE}.${filter}`));
        params.push(value);
      }
    }
    return {
      source: this.executor.queries.sql(`${NAMESPACE}.source`),
      where: clauses.length ? `WHERE ${clauses.join('\n  AND ')}` : '',
      params,
      order: this.executor.queries.sql(`${NAMESPACE}.${SORTS[query.sort]}`),
      direction: query.descending ? 'DESC' : 'ASC'
    };
  }

  private validateQuery(query: CollectionLibraryQuery): void {
    if (
      !isText(query.search, 256) ||
      query.search.includes('\0') ||
      (query.systemId !== null && !isSystemId(query.systemId)) ||
      (query.gameId !== undefined &&
        query.gameId !== null &&
        !isIntegerInRange(query.gameId, 1, Number.MAX_SAFE_INTEGER)) ||
      [query.genre, query.region, query.language].some(
        (code) =>
          code !== undefined && code !== null && (!isText(code, 64) || !code.trim() || code.includes('\0'))
      )
    ) {
      throw new Error('Invalid collection library filter.');
    }
    if (
      !isIntegerInRange(query.offset, 0, Number.MAX_SAFE_INTEGER) ||
      !isIntegerInRange(query.limit, 1, 200)
    ) {
      throw new Error('Invalid collection library page.');
    }
    if (
      typeof query.sort !== 'string' ||
      !Object.hasOwn(SORTS, query.sort) ||
      typeof query.descending !== 'boolean'
    ) {
      throw new Error('Invalid collection library sort.');
    }
  }
}
