import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ExportReceipt, ExportValidation } from '../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../shared';
import type { FileDestination } from '../../components/file-operations/file-destination';

export interface SystemExport {
  readonly destination: FileDestination;
  readonly systemId: string;
  readonly entries: readonly LibraryEntry[];
  readonly includeArtwork: boolean;
}

export interface Exporter extends RegistryIdentity {
  export(system: SystemExport): Promise<ExportReceipt>;
}

export interface ExportValidator {
  validate(
    entries: readonly LibraryEntry[],
    overrides: Readonly<Record<string, string>>
  ): {
    references: ReadonlyMap<string, { systemId: string; entries: readonly LibraryEntry[] }>;
    validation: ExportValidation;
  };
  validateSystem(system: SystemExport): void;
}

/** A system write failed after changing files or creating backups. */
export class SystemExportError extends Error {
  constructor(
    readonly receipt: ExportReceipt,
    cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}
