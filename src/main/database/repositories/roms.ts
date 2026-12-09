import type { LibraryEntry, LibraryPage, LibraryQuery, SystemCount } from '../../../shared';
import { isLibraryFilter, type IdentificationStatus } from '../../../contracts/library';
import { MAX_EXPORT_ENTRIES } from '../../../contracts/plugins/export';
import { isIntegerInRange } from '../../../contracts/validation';
import type { RomRepository } from '../../contracts/persistence';
import { DatabaseConnection, type QueryExecutor } from '../../components/sqlite';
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
    if (!Object.hasOwn(SORT_COLUMNS, query.sort)) {
      throw new Error('Invalid sort order.');
    }
    const { where, params } = buildFilter(this.executor, query);
    const countSql = this.executor.render('library.countGames', { where });
    const count = this.executor.findRequired<{ total: number }>({ sql: countSql }, ...params);
    return { items: this.readEntries(query, query.limit, query.offset), total: count.total };
  }

  public selectExportEntries(systemId: string | null): LibraryEntry[] {
    const query = { search: '', systemId, sort: 'name', descending: false } as const;
    if (!isLibraryFilter(query)) {
      throw new Error('Invalid library filter.');
    }
    const entries = this.readEntries(query, MAX_EXPORT_ENTRIES + 1, 0);
    if (entries.length > MAX_EXPORT_ENTRIES) {
      throw new Error('Export selection exceeds the 250,000 entry limit.');
    }
    return entries;
  }

  private readEntries(
    query: Omit<LibraryQuery, 'limit' | 'offset'>,
    limit: number,
    offset: number
  ): LibraryEntry[] {
    const { where, params } = buildFilter(this.executor, query);
    const pageSql = this.executor.render('library.pageGames', {
      where,
      order: this.executor.sql(SORT_COLUMNS[query.sort]),
      direction: query.descending ? 'DESC' : 'ASC'
    });
    const rows = this.executor.findAll<LibraryRow>({ sql: pageSql }, ...params, limit, offset);
    return rows.map((row) => ({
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
    }));
  }

  public listSystems(): SystemCount[] {
    return this.executor.findAll<SystemCount>('library.listSystems');
  }
}

export function createRomRepository(database: DatabaseConnection): RomRepository {
  return new SqliteRomRepository(DatabaseConnection.executorFor(database));
}
