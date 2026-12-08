import type { LibraryPage, LibraryQuery, SystemCount } from '../../../shared';
import { isLibraryFilter, type IdentificationStatus } from '../../../contracts/library';
import { isIntegerInRange } from '../../../contracts/validation';
import type { RomRepository } from '../../contracts/persistence';
import { DatabaseConnection } from '../database-connection';
import { QueryExecutor } from '../sql/query-executor';
import { buildFilter } from './library-filter';

type LibraryRow = {
  source: string;
  sourceSystemId: string;
  id: string;
  name: string;
  systemId: string;
  folder: string;
  filename: string;
  bytes: number;
  identificationStatus: IdentificationStatus | null;
  identifiedTitle: string | null;
  datName: string | null;
  metadataTitle: string | null;
  metadataDescription: string | null;
  metadataReleased: string | null;
  metadataDeveloper: string | null;
  metadataPublisher: string | null;
  metadataGenre: string | null;
  metadataProvider: string | null;
  metadataProviderId: string | null;
  metadataProviderSlug: string | null;
  metadataArtworkId: string | null;
  metadataSystemOverride: string | null;
};

const SORT_COLUMNS = {
  name: 'library.sortName',
  system: 'library.sortSystem',
  bytes: 'library.sortBytes'
} as const;

function buildLibraryQueries(executor: QueryExecutor, query: LibraryQuery) {
  if (!Object.hasOwn(SORT_COLUMNS, query.sort)) {
    throw new Error('Invalid sort order.');
  }
  const { where, params } = buildFilter(executor, query);
  return {
    countSql: executor.render('library.countGames', { where }),
    pageSql: executor.render('library.pageGames', {
      where,
      order: executor.sql(SORT_COLUMNS[query.sort]),
      direction: query.descending ? 'DESC' : 'ASC'
    }),
    params
  };
}

class SqliteRomRepository implements RomRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public queryLibrary(query: LibraryQuery): LibraryPage {
    if (!isLibraryFilter(query)) {
      throw new Error('Invalid library filter.');
    }
    if (
      !isIntegerInRange(query.offset, 0, Number.MAX_SAFE_INTEGER) ||
      !isIntegerInRange(query.limit, 1, 200)
    ) {
      throw new Error('Invalid library page.');
    }
    const { countSql, pageSql, params } = buildLibraryQueries(this.executor, query);
    const count = this.executor.findRequired<{ total: number }>({ sql: countSql }, ...params);
    const rows = this.executor.findAll<LibraryRow>({ sql: pageSql }, ...params, query.limit, query.offset);
    return {
      items: rows.map((row) => ({
        source: row.source,
        sourceSystemId: row.sourceSystemId,
        id: row.id,
        name: row.name,
        systemId: row.systemId,
        folder: row.folder,
        filename: row.filename,
        bytes: row.bytes,
        identificationStatus: row.identificationStatus ?? 'pending',
        identifiedTitle: row.identifiedTitle,
        datName: row.datName,
        metadata: row.metadataProvider
          ? {
              romId: row.id,
              title: row.metadataTitle ?? '',
              description: row.metadataDescription ?? '',
              released: row.metadataReleased ?? '',
              developer: row.metadataDeveloper ?? '',
              publisher: row.metadataPublisher ?? '',
              genre: row.metadataGenre ?? '',
              provider: row.metadataProvider,
              providerId: row.metadataProviderId,
              providerSlug: row.metadataProviderSlug,
              artworkId: row.metadataArtworkId,
              systemOverride: row.metadataSystemOverride
            }
          : null
      })),
      total: count.total
    };
  }

  public listSystems(): SystemCount[] {
    return this.executor.findAll<SystemCount>('library.listSystems');
  }
}

export function createRomRepository(database: DatabaseConnection): RomRepository {
  return new SqliteRomRepository(DatabaseConnection.executorFor(database));
}
