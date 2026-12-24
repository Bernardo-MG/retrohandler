import type { FileAvailability, RomFileData } from '../domain/model/rom-file';

export interface RomFileDetails extends RomFileData {
  availability: FileAvailability;
}
