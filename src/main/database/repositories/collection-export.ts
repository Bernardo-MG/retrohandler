import { MAX_EXPORT_ENTRIES } from '../../../contracts/plugins/export';
import { isSystemId } from '../../../contracts/system-id';
import type { RomArtwork } from '../../../contracts/collection-metadata';
import type { QueryExecutor } from '../../components/sqlite';
import type { CollectionExportEntry, CollectionExportLibrary } from '../../contracts/collection-export';
import type { CollectionRom } from '../../../contracts/collection';

type ExportRow = CollectionRom &
  Pick<CollectionExportEntry['metadata'], 'description' | 'releaseDate' | 'maxPlayers'>;

/** Read one coherent selection from the normalized catalogue, without inspecting ROM files. */
export class SqliteCollectionExportRepository implements CollectionExportLibrary {
  constructor(private readonly executor: QueryExecutor) {}

  public selectExportEntries(systemId: string | null): CollectionExportEntry[] {
    if (systemId !== null && !isSystemId(systemId)) {
      throw new Error('Invalid export system.');
    }
    return this.executor.transaction(() => {
      const rows = this.executor.findAll<ExportRow>(
        'collection-export.selectRoms',
        systemId,
        systemId,
        MAX_EXPORT_ENTRIES + 1
      );
      if (rows.length > MAX_EXPORT_ENTRIES) {
        throw new Error('Export selection exceeds the 250,000 entry limit.');
      }
      return rows.map(({ description, releaseDate, maxPlayers, ...rom }) => ({
        ...rom,
        metadata: {
          description,
          releaseDate,
          maxPlayers,
          genreNames: this.names('collection-export.genreNames', rom.id),
          developers: this.names('collection-metadata.romDevelopers', rom.id),
          publishers: this.names('collection-metadata.romPublishers', rom.id)
        },
        files: this.executor
          .findAll<CollectionExportEntry['files'][number]>('collection.filesForRom', rom.id)
          .map(({ relativePath, filename }) => ({ relativePath, filename })),
        artworks: this.executor
          .findAll<RomArtwork>('collection-artwork.list', rom.id)
          .map(({ type, filename }) => ({ type, filename }))
      }));
    });
  }

  public protectedRoots(): string[] {
    return this.executor.findAll<{ path: string }>('collection-export.protectedRoots').map((row) => row.path);
  }

  private names(query: string, romId: string): string[] {
    return this.executor.findAll<{ name: string }>(query, romId).map(({ name }) => name);
  }
}
