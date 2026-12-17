import type { CollectionMetadataFields, RomArtwork } from '../../contracts/collection-metadata';
import type { CollectionFile, CollectionRom } from '../../contracts/collection';

/** A catalogue snapshot for metadata export. File paths are relative to the ROM's path. */
export interface CollectionExportEntry extends CollectionRom {
  metadata: Pick<
    CollectionMetadataFields,
    'description' | 'releaseDate' | 'maxPlayers' | 'developers' | 'publishers'
  > & { genreNames: readonly string[] };
  files: readonly Pick<CollectionFile, 'relativePath' | 'filename'>[];
  artworks: readonly RomArtwork[];
}

export interface CollectionExportLibrary {
  selectExportEntries(systemId: string | null): CollectionExportEntry[];
  /** All registered containing directories, not only the current export selection. */
  protectedRoots(): string[];
}
