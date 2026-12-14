import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ExportReceipt, ExportValidation } from '../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../shared';
import type { FileDestination } from '../../components/file-operations/file-destination';

export interface FolderExport {
  readonly destination: FileDestination;
  readonly folder: string;
  readonly entries: readonly LibraryEntry[];
  readonly includeArtwork: boolean;
}

export interface Exporter extends RegistryIdentity {
  export(folderExport: FolderExport): Promise<ExportReceipt>;
}

export interface ExportValidator {
  validate(
    entries: readonly LibraryEntry[],
    overrides: Readonly<Record<string, string>>
  ): {
    references: ReadonlyMap<string, { folder: string; entries: readonly LibraryEntry[] }>;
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
