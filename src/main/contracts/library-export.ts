import type { ArtworkType } from '../../domain/model/rom-artwork';

/** A catalogue snapshot for metadata export. File paths are relative to the ROM's path. */
export interface RomExportEntry {
  id: string;
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  metadata: {
    description: string | null;
    releaseDate: string | null;
    maxPlayers: number | null;
    developers: readonly string[];
    publishers: readonly string[];
    genreNames: readonly string[];
  };
  files: readonly { relativePath: string; filename: string }[];
  artworks: readonly { type: ArtworkType; filename: string }[];
}

export interface LibraryExportReader {
  selectExportEntries(systemId: string | null): RomExportEntry[];
  /** All registered containing directories, not only the current export selection. */
  protectedRoots(): string[];
}
