import type { InspectionTarget } from '../../../contracts/collection-identification';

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
