import type { RegistryIdentity } from '../registry-identity';
import { isSystemId } from '../../domain/model/system-identity';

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

/** Transport and settings limits, independent of the selected exporter. */
export const MAX_EXPORT_MAPPING_LENGTH = 256;
export const MAX_EXPORT_ENTRIES = 250_000;

export function isExportMappingValue(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_EXPORT_MAPPING_LENGTH &&
    !/[\x00-\x1f\x7f-\x9f]/.test(value)
  );
}

/** Exporters define the meaning and destination-specific syntax of mapping values. */
export function isExportMappings(value: Record<string, unknown>): value is Record<string, string> {
  const entries = Object.entries(value);
  return (
    entries.length <= 1000 &&
    entries.every(([key, mapping]) => isSystemId(key) && isExportMappingValue(mapping))
  );
}
