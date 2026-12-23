import type { FileAvailability, RomFileData } from '../domain/model/rom-file';

export interface CollectionFileDetails extends RomFileData {
  availability: FileAvailability;
}
