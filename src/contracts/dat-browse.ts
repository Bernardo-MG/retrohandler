import type { DatGameComparisonInput } from '../domain/services/dat-definition';
import type { RomData } from '../domain/model/rom';

export interface DatGameQuery {
  datId: number;
  search: string;
  offset: number;
  limit: number;
}

export interface DatGameRecord {
  id: number;
  name: string;
  parentId: number | null;
}

export interface DatGameDetails {
  definition: DatGameComparisonInput;
  /** Recorded fingerprint matches, not verified complete releases. */
  matchingRoms: RomData[];
}
