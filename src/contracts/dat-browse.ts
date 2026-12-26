import type { DatGameComparisonInput } from '../domain/services/dat-definition';
import type { CompletenessStatus } from '../domain/services/completeness-result';
import type { RomData } from '../domain/model/rom';

export interface DatGameQuery {
  datId: number;
  search: string;
  coverage?: CompletenessStatus;
  offset: number;
  limit: number;
}

export interface DatGameRecord {
  id: number;
  name: string;
  parentId: number | null;
  recordedCoverage: CompletenessStatus;
}

export type DatCoverage = Record<CompletenessStatus, number>;

export interface DatGameDetails {
  /** Coverage of recorded inspections, not current filesystem availability. */
  recordedCoverage: CompletenessStatus;
  definition: DatGameComparisonInput;
  /** Recorded fingerprint matches, not verified complete releases. */
  matchingRoms: RomData[];
}
