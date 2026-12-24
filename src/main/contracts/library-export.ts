import type { RomMetadataFields } from '../../contracts/rom-metadata';
import type { RomArtworkData } from '../../domain/model/rom-artwork';
import type { RomFileData } from '../../domain/model/rom-file';
import type { RomData } from '../../domain/model/rom';

/** A catalogue snapshot for metadata export. File paths are relative to the ROM's path. */
export interface RomExportEntry extends RomData {
  metadata: Pick<
    RomMetadataFields,
    'description' | 'releaseDate' | 'maxPlayers' | 'developers' | 'publishers'
  > & { genreNames: readonly string[] };
  files: readonly Pick<RomFileData, 'relativePath' | 'filename'>[];
  artworks: readonly RomArtworkData[];
}

export interface LibraryExportReader {
  selectExportEntries(systemId: string | null): RomExportEntry[];
  /** All registered containing directories, not only the current export selection. */
  protectedRoots(): string[];
}
