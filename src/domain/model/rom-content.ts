import { normalizeFingerprints, type FingerprintData } from './fingerprint';

export interface InspectedContent {
  entryPath: string | null;
  bytes: number;
  fingerprints: readonly FingerprintData[];
}

export interface RomContentData {
  entryPath: string | null;
  bytes: number;
  fingerprints: readonly FingerprintData[];
  id: number;
  fileId: number;
}

/** Content with the physical filename needed for descriptor comparison. */
export interface StoredContent extends RomContentData {
  filename: string;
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
    this.state = { ...data, ...RomContent.validate(data) };
  }

  public toData(): RomContentData {
    return { ...this.state, fingerprints: this.state.fingerprints.map((value) => ({ ...value })) };
  }

  public static validate(content: InspectedContent): InspectedContent {
    const entryPath = content.entryPath === null ? null : archiveEntryPath(content.entryPath);
    const fingerprints = normalizeFingerprints(content.fingerprints);
    if (!Number.isSafeInteger(content.bytes) || content.bytes < 0) {
      throw new Error('Invalid or duplicate inspected content.');
    }
    return { entryPath, bytes: content.bytes, fingerprints };
  }
}
