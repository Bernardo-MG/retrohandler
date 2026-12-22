import { archiveEntryPath, type InspectedContent } from './rom-content';
import { normalizeFingerprints } from './fingerprint';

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

export function validateInspection(inspection: FileInspection): FileInspection {
  if (
    !Number.isSafeInteger(inspection.bytes) ||
    inspection.bytes < 0 ||
    (inspection.modifiedAt !== null && !Number.isFinite(inspection.modifiedAt)) ||
    !['inspected', 'unsupported', 'error'].includes(inspection.status) ||
    (inspection.status === 'inspected' && (inspection.modifiedAt === null || !inspection.contents.length)) ||
    (inspection.status === 'error' && inspection.contents.length > 0)
  ) {
    throw new Error('Invalid physical file inspection.');
  }
  const paths = new Set<string | null>();
  const contents = inspection.contents.map((content) => {
    const entryPath = content.entryPath === null ? null : archiveEntryPath(content.entryPath);
    const fingerprints = normalizeFingerprints(content.fingerprints);
    if (
      !Number.isSafeInteger(content.bytes) ||
      content.bytes < 0 ||
      paths.has(entryPath) ||
      (entryPath === null && (inspection.contents.length !== 1 || content.bytes !== inspection.bytes)) ||
      (inspection.status === 'inspected' && !fingerprints.length)
    ) {
      throw new Error('Invalid or duplicate inspected content.');
    }
    paths.add(entryPath);
    return { entryPath, bytes: content.bytes, fingerprints };
  });
  return { ...inspection, contents };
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
