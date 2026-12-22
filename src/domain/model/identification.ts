import type { Completeness } from './completeness';

export interface DatComparison {
  gameId: number;
  datId: number;
  datName: string;
  name: string;
  confidence: 'unknown' | 'probable' | 'verified';
  completeness: Completeness;
}

export interface Identification {
  status: IdentificationStatus;
  /** Null when no coherent catalogue definition describes the ROM. */
  completeness: Completeness | null;
  comparisons: DatComparison[];
}

export const COLLECTION_IDENTIFICATION_STATUSES = [
  'pending',
  'unknown',
  'probable',
  'verified',
  'ambiguous'
] as const;

export type IdentificationStatus = (typeof COLLECTION_IDENTIFICATION_STATUSES)[number];
