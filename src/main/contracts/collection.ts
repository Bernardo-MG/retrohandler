/** A logical release, independent of its physical files and optional game grouping. */
export interface CollectionRom {
  id: string;
  gameId: number | null;
  systemId: string;
  title: string;
  version: string | null;
  path: string;
  entryName: string;
}

export const INSPECTION_STATUSES = ['pending', 'inspected', 'unsupported', 'error'] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

export interface CollectionFile {
  id: number;
  romId: string;
  relativePath: string;
  filename: string;
  bytes: number;
  modifiedAt: number | null;
  inspectionStatus: InspectionStatus;
}

/** A scanner supplies an entry and the absolute paths of its associated files. */
export interface DiscoveredRom {
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  files: readonly string[];
}

/** Availability is checked against the filesystem, never stored as catalogue data. */
export type FileAvailability = 'available' | 'missing' | 'unavailable';

export interface CollectionFileDetails extends CollectionFile {
  availability: FileAvailability;
}

export interface CollectionRegistration {
  register(discoveries: readonly DiscoveredRom[]): CollectionRom[];
}
