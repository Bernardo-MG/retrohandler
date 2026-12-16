import type { CollectionFile, InspectionStatus } from './collection';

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

export interface DatCatalogueReceipt {
  id: number;
  name: string;
  games: number;
  entries: number;
}

/** A snapshot of the registered file and its containing ROM. */
export interface InspectionTarget extends CollectionFile {
  path: string;
  entryName: string;
}

export interface InspectedContent {
  entryPath: string | null;
  bytes: number;
  fingerprints: readonly Fingerprint[];
}

export interface FileInspection {
  bytes: number;
  modifiedAt: number | null;
  status: Exclude<InspectionStatus, 'pending'>;
  contents: readonly InspectedContent[];
}

export interface StoredContent extends InspectedContent {
  id: number;
  fileId: number;
  filename: string;
}

export interface StoredDatEntry extends DatEntryDefinition {
  id: number;
}

export interface StoredDatGame {
  id: number;
  datId: number;
  datName: string;
  name: string;
  parentId: number | null;
  entries: StoredDatEntry[];
}

/** Evidence is derived from the two sets of fingerprints, not persisted in the match table. */
export interface ContentMatch {
  contentId: number;
  datEntryId: number;
  gameId: number;
  algorithm: FingerprintAlgorithm;
}

export type InspectedFileAvailability = 'available' | 'missing' | 'changed' | 'unavailable';

export interface FileObservation {
  file: InspectionTarget;
  availability: InspectedFileAvailability;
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

export interface FileInspectionReceipt {
  fileId: number;
  status: 'cached' | 'inspected' | 'unsupported' | 'error' | 'missing';
  message?: string;
}

export interface CollectionIdentificationRepository {
  importDat(dat: CollectionDat, replaceExisting: boolean): DatCatalogueReceipt | null;
  removeDat(id: number): boolean;
  listDats(): DatCatalogueReceipt[];
  targetsForRom(romId: string): InspectionTarget[];
  targetsForSystem(systemId: string): InspectionTarget[];
  findTarget(fileId: number): InspectionTarget | null;
  saveInspection(target: InspectionTarget, inspection: FileInspection): void;
  contentsForRom(romId: string): StoredContent[];
  matchesForRom(romId: string): ContentMatch[];
  definitionsForRom(romId: string): StoredDatGame[];
  findDefinition(id: number): StoredDatGame | null;
}
