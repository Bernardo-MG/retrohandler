import type { Fingerprint } from './fingerprint';

export interface InspectedContent {
  entryPath: string | null;
  bytes: number;
  fingerprints: readonly Fingerprint[];
}

export interface RomContent extends InspectedContent {
  id: number;
  fileId: number;
}

/** Content with the physical filename needed for descriptor comparison. */
export interface StoredContent extends RomContent {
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
