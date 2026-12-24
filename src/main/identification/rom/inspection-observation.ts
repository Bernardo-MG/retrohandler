import type { FileAvailability } from '../../../domain/services/inspection-evidence';
import type { InspectionTarget } from '../../../domain/repositories/rom';

export interface FileObservation {
  file: InspectionTarget;
  availability: FileAvailability;
}
