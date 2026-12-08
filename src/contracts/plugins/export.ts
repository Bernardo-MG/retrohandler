import type { RegistryIdentity } from '../registry-identity';
import { isSystemId } from '../system-id';

/** Local export never writes to ROM sources. */
export interface ExportOptions {
  systemId: string | null;
  destination: string;
  includeArtwork: boolean;
  overrides: Record<string, string>;
}

export interface ExportValidation {
  exportableRoms: number;
  skippedRoms: number;
  warnings: string[];
  collisions: {
    path: string;
    candidates: { id: string; source: string; path: string }[];
  }[];
}

/** A main-process preparation awaiting execution or collision resolution. */
export interface ExportReview extends ExportValidation {
  preparationId: string;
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
  prepareExport(exporterId: string, options: ExportOptions): Promise<ExportReview>;
  runExport(preparationId: string, selections: Record<string, string>): Promise<ExportReceipt>;
  discardExport(preparationId: string): Promise<void>;
}

/** Syntax of system-folder mappings; destination filesystem rules are checked during export. */
export function isExportFolderMapping(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);
}

/** Mapping keys and values share the same syntax at every input boundary. */
export function isExportMappings(value: Record<string, unknown>): value is Record<string, string> {
  return Object.entries(value).every(([key, folder]) => isSystemId(key) && isExportFolderMapping(folder));
}
