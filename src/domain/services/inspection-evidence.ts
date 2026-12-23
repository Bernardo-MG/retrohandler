import type { FileAvailability, RomFileData } from '../model/rom-file';
import type { RomContentData } from '../model/rom-content';

export interface FileObservation {
  file: InspectionTarget;
  availability: FileAvailability;
}

/** A snapshot of the registered file and its containing ROM. */
export interface InspectionTarget extends RomFileData {
  path: string;
  entryName: string;
}

/** Content with the physical filename needed for descriptor comparison. */
export interface RomContentComparisonInput extends RomContentData {
  filename: string;
}

/** An inspection is valid only for the same registered physical file snapshot. */
export function sameInspectionTarget(left: InspectionTarget, right: InspectionTarget): boolean {
  return (
    left.id === right.id &&
    left.romId === right.romId &&
    left.path === right.path &&
    left.entryName === right.entryName &&
    left.relativePath === right.relativePath &&
    left.filename === right.filename &&
    left.bytes === right.bytes &&
    left.modifiedAt === right.modifiedAt &&
    left.inspectionStatus === right.inspectionStatus
  );
}
