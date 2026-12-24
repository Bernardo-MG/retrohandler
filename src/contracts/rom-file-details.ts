import type { InspectionStatus } from '../domain/model/rom-file';
import type { FileAvailability } from '../domain/services/inspection-evidence';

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
