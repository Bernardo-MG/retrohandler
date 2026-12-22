import type { RomFile, FileAvailability } from '../domain/model/rom-file';
export type { RomData as Rom } from '../domain/model/rom';
export type { InspectionStatus, RomFile, FileAvailability } from '../domain/model/rom-file';

export interface CollectionFileDetails extends RomFile {
  availability: FileAvailability;
}
