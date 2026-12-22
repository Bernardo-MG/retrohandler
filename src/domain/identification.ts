import type { CollectionFile, FileAvailability, InspectionStatus } from './collection';

export type FingerprintAlgorithm = 'crc32' | 'md5' | 'sha1' | 'chd_sha1';

export interface Fingerprint {
  algorithm: FingerprintAlgorithm;
  hash: string;
}

export interface DatEntryDefinition {
  filename: string;
  fingerprints: readonly Fingerprint[];
}

export interface DatGameDefinition {
  name: string;
  parent: string | null;
  entries: readonly DatEntryDefinition[];
}

export interface CollectionDat {
  name: string;
  games: readonly DatGameDefinition[];
}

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

export interface DatEntry extends DatEntryDefinition {
  id: number;
}

export interface DatGame {
  id: number;
  datId: number;
  name: string;
  parentId: number | null;
  entries: DatEntry[];
}

/** DAT game enriched with the catalogue display name. */
export interface StoredDatGame extends DatGame {
  datName: string;
}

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

export interface Completeness {
  status: CompletenessStatus;
  expected: number;
  matched: number;
  /** Null when absence cannot be established from the available evidence. */
  missing: number | null;
  extra: number | null;
  exact: boolean;
}

export interface DatComparison {
  gameId: number;
  datId: number;
  datName: string;
  name: string;
  confidence: 'unknown' | 'probable' | 'verified';
  completeness: Completeness;
}

export interface CollectionIdentification {
  status: CollectionIdentificationStatus;
  /** Null when no coherent catalogue definition describes the ROM. */
  completeness: Completeness | null;
  comparisons: DatComparison[];
}

export interface FileObservation {
  file: InspectionTarget;
  availability: FileAvailability;
}

/** A snapshot of the registered file and its containing ROM. */
export interface InspectionTarget extends CollectionFile {
  path: string;
  entryName: string;
}

export const COLLECTION_IDENTIFICATION_STATUSES = [
  'pending',
  'unknown',
  'probable',
  'verified',
  'ambiguous'
] as const;

export type CollectionIdentificationStatus = (typeof COLLECTION_IDENTIFICATION_STATUSES)[number];

export const COMPLETENESS_STATUSES = ['unknown', 'complete', 'partial', 'missing'] as const;

export type CompletenessStatus = (typeof COMPLETENESS_STATUSES)[number];

export interface DatCatalogue {
  id: number;
  name: string;
}

export interface DatCatalogueReceipt extends DatCatalogue {
  games: number;
  entries: number;
}

export interface FileInspection {
  bytes: number;
  modifiedAt: number | null;
  status: Exclude<InspectionStatus, 'pending'>;
  contents: readonly InspectedContent[];
}
