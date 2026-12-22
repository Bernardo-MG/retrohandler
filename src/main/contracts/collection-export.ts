import type { CollectionMetadataFields } from '../../domain/model/rom-metadata';
import type { RomArtwork } from '../../domain/model/rom-artwork';
import type { RomFile } from '../../domain/model/rom-file';
import type { RomData } from '../../domain/model/rom';

/** A catalogue snapshot for metadata export. File paths are relative to the ROM's path. */
export interface CollectionExportEntry extends RomData {
  metadata: Pick<
    CollectionMetadataFields,
    'description' | 'releaseDate' | 'maxPlayers' | 'developers' | 'publishers'
  > & { genreNames: readonly string[] };
  files: readonly Pick<RomFile, 'relativePath' | 'filename'>[];
  artworks: readonly RomArtwork[];
}

export interface CollectionExportLibrary {
  selectExportEntries(systemId: string | null): CollectionExportEntry[];
  /** All registered containing directories, not only the current export selection. */
  protectedRoots(): string[];
}
