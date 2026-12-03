import type { ExportOptions } from '../../../contracts/plugins/export';
import type { FileDestination } from '../../components/file-operations/file-destination';
import type { FileOperation } from '../../components/file-operations/file-operation';

/** Validated destination and settings for building a filesystem export definition. */
export type ExportTargetOptions = Readonly<
  Pick<ExportOptions, 'includeArtwork' | 'overrides'> & { destination: FileDestination }
>;

/** A reference, a planned write, or a destination that could not be planned. */
export type ExportDefinitionEntry =
  | { kind: 'rom'; source: string; relativeDestination: string; size: number }
  | { kind: 'artwork' | 'gamelist'; operation: FileOperation }
  | { kind: 'artwork' | 'gamelist'; source: string; relativeDestination: string; size: number; conflict: string };

export interface ExportDefinition {
  entries: readonly ExportDefinitionEntry[];
  systems: readonly string[];
  warnings: readonly string[];
  skippedRoms: number;
}
