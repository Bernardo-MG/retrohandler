import type { FileAvailability, RomFileData } from '../model/rom-file';
import type { RomContentData } from '../model/rom-content';

export interface FileObservation {
  file: RomFileData;
  availability: FileAvailability;
}

/** Content with the physical filename needed for descriptor comparison. */
export interface RomContentComparisonInput extends RomContentData {
  filename: string;
}
