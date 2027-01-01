import { MAX_EXPORT_ENTRIES } from '../../../contracts/plugins/export';
import { isSystemId } from '../../../domain/model/system-identity';
import type { QueryExecutor } from '../../components/sqlite';
import type { LibraryExportReader } from '../../export/library-export-reader';
import type { RomExportEntry } from '../../plugins/capabilities';
import { SqliteRomRepository } from './rom';

type ExportRow = Omit<RomExportEntry, 'metadata' | 'entryPoints' | 'disks' | 'artworks'> &
  Pick<RomExportEntry['metadata'], 'description' | 'releaseDate' | 'maxPlayers'>;

/** Read one coherent selection from the normalized catalogue, without inspecting ROM files. */
export class SqliteLibraryExportRepository implements LibraryExportReader {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public protectedRoots(): string[] {
    return this.executor.findAll<{ path: string }>('library-export.protectedRoots').map((row) => row.path);
  }

  public selectExportEntries(systemId: string | null): RomExportEntry[] {
    if (systemId !== null && !isSystemId(systemId)) {
      throw new Error('Invalid export system.');
    }
    return this.executor.transaction(() => {
      const rows = this.executor.findAll<ExportRow>(
        'library-export.selectRoms',
        systemId,
        systemId,
        MAX_EXPORT_ENTRIES + 1
      );
      if (rows.length > MAX_EXPORT_ENTRIES) {
        throw new Error('Export selection exceeds the 250,000 entry limit.');
      }
      const roms = new SqliteRomRepository(this.executor);
      return rows.map(({ description, releaseDate, maxPlayers, ...rom }) => ({
        ...rom,
        metadata: {
          description,
          releaseDate,
          maxPlayers,
          genreNames: this.names('library-export.genreNames', rom.id),
          developers: this.names('rom-metadata.romDevelopers', rom.id),
          publishers: this.names('rom-metadata.romPublishers', rom.id)
        },
        entryPoints: roms.entryPointsForRom(rom.id),
        disks: roms.disksForRom(rom.id),
        artworks: this.executor
          .findAll<RomExportEntry['artworks'][number]>('rom-artwork.list', rom.id)
          .map(({ type, filename }) => ({ type, filename }))
      }));
    });
  }

  // Private methods

  private names(query: string, romId: string): string[] {
    return this.executor.findAll<{ name: string }>(query, romId).map(({ name }) => name);
  }

}
