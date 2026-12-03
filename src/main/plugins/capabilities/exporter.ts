import type { LibraryEntry } from '../../../shared';
import type { ExportOptions } from '../../../contracts/plugins/export';
import type { FileDestination } from '../../components/file-operations/file-destination';
import type { ExportDraft } from './export-draft';

/** Only the validated destination and target settings are needed by a strategy. */
export type ExportTargetOptions = Readonly<
  Pick<ExportOptions, 'includeArtwork' | 'overrides'> & { destination: FileDestination }
>;

/** Prepare a read-only draft and write operations for a validated destination. */
export interface Exporter {
  readonly id: string;
  readonly name: string;

  prepareDraft(entries: readonly LibraryEntry[], options: ExportTargetOptions): Promise<ExportDraft>;
}
