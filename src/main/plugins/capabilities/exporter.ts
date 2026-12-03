import type { LibraryEntry } from '../../../shared';
import type { ExportOptions } from '../../../contracts/plugins/export';
import type { FileDestination } from '../../components/file-operations/file-destination';
import type { ExportDefinition } from './export-definition';

/** Only the validated destination and target settings are needed by a strategy. */
export type ExportTargetOptions = Readonly<
  Pick<ExportOptions, 'includeArtwork' | 'overrides'> & { destination: FileDestination }
>;

/** Prepare a definition of references and planned writes for a validated destination. */
export interface Exporter {
  readonly id: string;
  readonly name: string;

  prepareDefinition(
    entries: readonly LibraryEntry[],
    options: ExportTargetOptions
  ): Promise<ExportDefinition>;
}
