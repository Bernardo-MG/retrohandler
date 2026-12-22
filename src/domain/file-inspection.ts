import type { FileInspection } from './identification';
import { archiveEntryPath } from './content-path';
import { normalizeFingerprints } from './fingerprints';

export function validateInspection(inspection: FileInspection): FileInspection {
  if (
    !Number.isSafeInteger(inspection.bytes) ||
    inspection.bytes < 0 ||
    (inspection.modifiedAt !== null && !Number.isFinite(inspection.modifiedAt)) ||
    !['inspected', 'unsupported', 'error'].includes(inspection.status) ||
    (inspection.status === 'inspected' &&
      (inspection.modifiedAt === null || !inspection.contents.length)) ||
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
