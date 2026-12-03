import type { RegistryIdentity } from '../registry-identity';

/** Local export is preview-first; no export writes to source collections. */
export interface ExportOptions {
  source: string | null;
  destination: string;
  includeArtwork: boolean;
  overrides: Record<string, string>;
}
export interface ExportFile {
  source: string;
  relativeDestination: string;
  size: number;
  kind: 'rom' | 'artwork' | 'gamelist';
  action?: 'create' | 'update' | 'reuse';
}
export interface ExportPlan {
  destination: string;
  files: ExportFile[];
  systems: string[];
  warnings: string[];
  conflicts: string[];
  /** Output bytes for creates and updates, excluding ROM references, reused files and backups. */
  bytes: number;
  fingerprint: string;
  skippedRoms: number;
}
export interface ExportReceipt {
  copied: number;
  backups?: string[];
}

export interface ExporterApi {
  listExporters(): Promise<RegistryIdentity[]>;
  chooseExportFolder(): Promise<string | null>;
  previewExport(exporterId: string, options: ExportOptions): Promise<ExportPlan>;
  runExport(exporterId: string, options: ExportOptions, fingerprint: string): Promise<ExportReceipt>;
}

/** Syntax of system-folder mappings; destination filesystem rules are checked during export. */
export function isExportFolderMapping(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);
}
