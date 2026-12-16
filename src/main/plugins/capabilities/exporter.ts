import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ExportReceipt, ExportValidation } from '../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../shared';
import type { FileDestination } from '../../components/file-operations/file-destination';

export interface FolderExport<T = LibraryEntry> {
  readonly destination: FileDestination;
  readonly folder: string;
  readonly entries: readonly T[];
  readonly includeArtwork: boolean;
}

export interface Exporter<T = LibraryEntry> extends RegistryIdentity {
  export(folderExport: FolderExport<T>): Promise<ExportReceipt>;
}

export interface ExportValidator<T = LibraryEntry> {
  validate(
    entries: readonly T[],
    overrides: Readonly<Record<string, string>>
  ): {
    references: ReadonlyMap<string, { folder: string; entries: readonly T[] }>;
    validation: ExportValidation;
  };
  validateFolderExport(folderExport: FolderExport<T>): void;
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
