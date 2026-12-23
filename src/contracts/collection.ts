import type { FileAvailability, RomFileData } from '../domain/model/rom-file';
export type { RomData as Rom } from '../domain/model/rom';
export type { FileAvailability, InspectionStatus, RomFileData as RomFile } from '../domain/model/rom-file';

export interface CollectionFileDetails extends RomFileData {
  availability: FileAvailability;
}
