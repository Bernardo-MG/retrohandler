import type { InspectedContent } from './rom-content';

export type InspectionStatus = 'pending' | 'inspected' | 'unsupported' | 'error';

export interface RomFile {
  id: number;
  romId: string;
  relativePath: string;
  filename: string;
  bytes: number;
  modifiedAt: number | null;
  inspectionStatus: InspectionStatus;
}

/** Availability is checked against the filesystem, never stored as catalogue data. */
export type FileAvailability = 'available' | 'missing' | 'changed' | 'unavailable';

export interface FileObservation {
  file: InspectionTarget;
  availability: FileAvailability;
}

/** A snapshot of the registered file and its containing ROM. */
export interface InspectionTarget extends RomFile {
  path: string;
  entryName: string;
}

export interface FileInspection {
  bytes: number;
  modifiedAt: number | null;
  status: Exclude<InspectionStatus, 'pending'>;
  contents: readonly InspectedContent[];
}
