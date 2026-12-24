import type { FileAvailability, InspectionStatus } from '../domain/model/rom-file';

/** Registered file information combined with current filesystem availability. */
export interface RomFileDetails {
  id: number;
  romId: string;
  relativePath: string;
  filename: string;
  bytes: number;
  modifiedAt: number | null;
  inspectionStatus: InspectionStatus;
  availability: FileAvailability;
}
