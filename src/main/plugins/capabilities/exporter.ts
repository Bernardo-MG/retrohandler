import type { RomEntryPointData } from '../../../domain/model/rom-entry-point';
import type { RomDiskData } from '../../../domain/model/rom-disk';
import type { ArtworkType } from '../../../domain/model/rom-artwork';
import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ExportReceipt, ExportValidation } from '../../../contracts/plugins/export';
import type { FileDestination } from '../../components/filesystem/file-destination';

/** A catalogue snapshot for metadata export. File paths are relative to the ROM's path. */
export interface RomExportEntry {
  id: string;
  systemId: string;
  title: string;
  path: string;
  metadata: {
    description: string | null;
    releaseDate: string | null;
    maxPlayers: number | null;
    developers: readonly string[];
    publishers: readonly string[];
    genreNames: readonly string[];
  };
  entryPoints: readonly RomEntryPointData[];
  disks: readonly RomDiskData[];
  artworks: readonly { type: ArtworkType; filename: string }[];
}

export interface FolderExport {
  readonly destination: FileDestination;
  readonly folder: string;
  readonly entries: readonly RomExportEntry[];
  readonly includeArtwork: boolean;
}

export interface Exporter extends RegistryIdentity {
  readonly description?: string;
  export(folderExport: FolderExport): Promise<ExportReceipt>;
}

export interface ExportValidator {
  validate(
    entries: readonly RomExportEntry[],
    overrides: Readonly<Record<string, string>>
  ): {
    references: ReadonlyMap<string, { folder: string; entries: readonly RomExportEntry[] }>;
    validation: ExportValidation;
  };
  validateFolderExport(folderExport: FolderExport): void;
}

/** A folder write failed after changing files or creating backups. */
export class FolderExportError extends Error {

  constructor(
    readonly receipt: ExportReceipt,
    cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }

}
