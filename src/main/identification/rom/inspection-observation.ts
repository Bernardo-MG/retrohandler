import type { FileAvailability } from '../../../domain/model/rom-file';
import type { InspectionTarget } from '../../../domain/repositories/rom';

export interface FileObservation {
  file: InspectionTarget;
  availability: FileAvailability;
}
