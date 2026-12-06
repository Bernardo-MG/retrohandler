import type { RegistryIdentity } from '../registry-identity';

/** Local export never writes to source collections. */
export interface ExportOptions {
  source: string | null;
  destination: string;
  includeArtwork: boolean;
  overrides: Record<string, string>;
}
export interface ExportReceipt {
  copied: number;
  backups?: string[];
  warnings?: string[];
  skippedRoms?: number;
}

export interface ExporterApi {
  listExporters(): Promise<RegistryIdentity[]>;
  chooseExportFolder(): Promise<string | null>;
  runExport(exporterId: string, options: ExportOptions): Promise<ExportReceipt>;
}

/** Syntax of system-folder mappings; destination filesystem rules are checked during export. */
export function isExportFolderMapping(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);
}
