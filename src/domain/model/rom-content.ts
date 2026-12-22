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
