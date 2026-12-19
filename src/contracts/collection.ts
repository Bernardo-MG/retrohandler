import type { CollectionFile, FileAvailability } from '../domain/collection';
export type { CollectionRom, InspectionStatus, CollectionFile, FileAvailability } from '../domain/collection';

/** A scanner supplies an entry and the absolute paths of its associated files. */
export interface DiscoveredRom {
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  files: readonly string[];
}

export interface CollectionFileDetails extends CollectionFile {
  availability: FileAvailability;
}
