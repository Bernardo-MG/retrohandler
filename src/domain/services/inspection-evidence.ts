import type { DatMatch } from '../model/dat-match';
import type { FingerprintAlgorithm } from '../model/fingerprint';
import type { RomFileData } from '../model/rom-file';
import type { RomContentData } from '../model/rom-content';

/** Observed availability, not persisted file state. */
export type FileAvailability = 'available' | 'missing' | 'changed' | 'unavailable';

export interface FileObservation {
  file: RomFileData;
  availability: FileAvailability;
  auxiliary: boolean;
}

/** Content with the physical filename needed for descriptor comparison. */
export interface RomContentComparisonInput extends RomContentData {
  filename: string;
}

/** Classified content evidence used by the evaluator. */
export interface ClassifiedContent extends RomContentData {
  auxiliary: boolean;
  archivedPlaylist: boolean;
}

/** Derived fingerprint evidence, not a persisted match. */
export interface ContentMatch extends DatMatch {
  gameId: number;
  algorithm: FingerprintAlgorithm;
}
