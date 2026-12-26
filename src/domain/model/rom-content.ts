import { isNumericId } from './numeric-identity';
import { normalizeFingerprints, type FingerprintData } from './fingerprint';

export interface RomContentData {
  id: number;
  fileId: number;
  entryPath: string | null;
  bytes: number;
  fingerprints: readonly FingerprintData[];
}

/** Archive member identity is container-relative, never a host filesystem destination. */
export function archiveEntryPath(name: string): string {
  const normalized = name.replace(/\\/g, '/');
  if (
    /[\0\r\n]/.test(normalized) ||
    /^[A-Za-z]:/.test(normalized) ||
    normalized.split('/').some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error(`Invalid archive member path: ${name}`);
  }
  return normalized;
}

/** Content owns its member identity, size and compatible digest set. */
export class RomContent {

  private readonly state: RomContentData;

  constructor(data: RomContentData) {
    if (!isNumericId(data.id) || !isNumericId(data.fileId)) {
      throw new Error('Invalid rom content identity.');
    }
    this.state = { ...data, ...RomContent.validate(data) };
  }

  // Public methods

  public toData(): RomContentData {
    return { ...this.state, fingerprints: this.state.fingerprints.map((value) => ({ ...value })) };
  }

  public static validate(
    content: Omit<RomContentData, 'id' | 'fileId'>
  ): Omit<RomContentData, 'id' | 'fileId'> {
    const entryPath = content.entryPath === null ? null : archiveEntryPath(content.entryPath);
    const fingerprints = normalizeFingerprints(content.fingerprints);
    if (!Number.isSafeInteger(content.bytes) || content.bytes < 0) {
      throw new Error('Invalid or duplicate inspected content.');
    }
    return { entryPath, bytes: content.bytes, fingerprints };
  }

}
