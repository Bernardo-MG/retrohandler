import type { CollectionFile, FileAvailability } from '../domain/collection';
export type { CollectionRom, InspectionStatus, CollectionFile, FileAvailability } from '../domain/collection';

export interface CollectionFileDetails extends CollectionFile {
  availability: FileAvailability;
}
