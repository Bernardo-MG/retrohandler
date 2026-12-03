import type { FileOperation } from '../../components/file-operations/file-operation';

/** A reference, a planned write, or a destination that could not be planned. */
export type ExportDraftEntry =
  | { kind: 'rom'; source: string; relativeDestination: string; size: number }
  | { kind: 'artwork' | 'gamelist'; operation: FileOperation }
  | { kind: 'artwork' | 'gamelist'; source: string; relativeDestination: string; size: number; conflict: string };

export interface ExportDraft {
  entries: readonly ExportDraftEntry[];
  systems: readonly string[];
  warnings: readonly string[];
  skippedRoms: number;
}
