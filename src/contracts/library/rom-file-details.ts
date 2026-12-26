import type { RomFileData } from '../../domain/model/rom-file';
import type { FileAvailability } from '../../domain/services/inspection-evidence';

/** Registered file information combined with current filesystem availability. */
export interface RomFileDetails extends RomFileData {
  availability: FileAvailability;
}
