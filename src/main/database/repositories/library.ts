import { isSystemId } from '../../../domain/model/system-identity';
import { isIntegerInRange, isText } from '../../../contracts/validation';
import type { QueryExecutor } from '../../components/sqlite';
import type {
  LibraryCounts,
  LibraryPage,
  LibraryQuery,
  LibraryRecord,
  LibraryStatistics,
  LibrarySystemCounts,
  GameGroup
} from '../../../contracts/library/library-browse';
import type { LibraryReader } from '../../library/library-ports';

const NAMESPACE = 'library';
const SORTS = {
  title: 'sortTitle',
  system: 'sortSystem',
  bytes: 'sortBytes'
} as const;

/** Read logical releases and their optional game relationships. */
export class SqliteLibraryRepository implements LibraryReader {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public findEntry(romId: string): LibraryRecord | null {
    const sql = this.executor.queries.render(`${NAMESPACE}.findEntry`, {
      source: this.executor.queries.sql(`${NAMESPACE}.source`),
      columns: this.executor.queries.sql(`${NAMESPACE}.columns`),
      details: this.executor.queries.sql(`${NAMESPACE}.details`),
      files: this.fileTotals('WHERE rom_id = ?')
    });
    return this.executor.findOne<LibraryRecord>({ sql }, romId, romId);
  }

  public findGame(id: number): GameGroup | null {
    return this.executor.findOne<GameGroup>(`${NAMESPACE}.findGame`, id);
  }

  public listGames(): GameGroup[] {
    return this.executor.findAll<GameGroup>(`${NAMESPACE}.listGames`);
  }

  public matchingRomIds(query: LibraryQuery): string[] {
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

  public queryLibrary(query: LibraryQuery): LibraryPage<LibraryRecord> {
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
      items: this.executor.findAll<LibraryRecord>({ sql: page }, ...params, query.limit, query.offset)
    }));
  }

  public statistics(): LibraryStatistics {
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
      total: this.executor.findRequired<LibraryCounts>({ sql: totals }),
      systems: this.executor.findAll<LibrarySystemCounts>({ sql: systems })
    }));
  }

  // Private methods

  private fileTotals(scope: '' | 'WHERE rom_id = ?' = ''): string {
    return this.executor.queries.render(`${NAMESPACE}.files`, { scope });
  }

  private selection(query: LibraryQuery): {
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

  private validateQuery(query: LibraryQuery): void {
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
      throw new Error('Invalid library filter.');
    }
    if (
      !isIntegerInRange(query.offset, 0, Number.MAX_SAFE_INTEGER) ||
      !isIntegerInRange(query.limit, 1, 200)
    ) {
      throw new Error('Invalid library page.');
    }
    if (
      typeof query.sort !== 'string' ||
      !Object.hasOwn(SORTS, query.sort) ||
      typeof query.descending !== 'boolean'
    ) {
      throw new Error('Invalid library sort.');
    }
  }

}
