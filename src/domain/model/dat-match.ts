import type { FingerprintAlgorithm } from './fingerprint';

/** Relationship between actual content and an expected DAT entry. */
export interface DatMatch {
  contentId: number;
  datEntryId: number;
}

/** Evidence is derived from the two sets of fingerprints, not persisted in the match table. */
export interface ContentMatch extends DatMatch {
  gameId: number;
  algorithm: FingerprintAlgorithm;
}
