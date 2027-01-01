import type { DatEntryDefinition } from '../domain/model/dat-catalogue';
export const DAT_COVERAGE_STATUSES = ['verified', 'unmatched'] as const;
export type DatCoverageStatus = (typeof DAT_COVERAGE_STATUSES)[number];
import type { RomData } from '../domain/model/rom';

export interface DatGameQuery {
  datId: number;
  search: string;
  coverage?: DatCoverageStatus;
  offset: number;
  limit: number;
}

export interface DatGameRecord {
  id: number;
  name: string;
  parentId: number | null;
  recordedCoverage: DatCoverageStatus;
}

export type DatCoverage = Record<DatCoverageStatus, number>;

export interface DatGameDetails {
  /** Coverage of persisted validation results, not current filesystem availability. */
  recordedCoverage: DatCoverageStatus;
  definition: DatDefinitionDetails;
  /** Registered releases with a verified DAT match. */
  matchingRoms: RomData[];
}

/** Read projection enriched with the catalogue display name. */
export interface DatDefinitionDetails {
  id: number;
  datId: number;
  name: string;
  parentId: number | null;
  metadata?: Readonly<Record<string, string>>;
  entries: (DatEntryDefinition & { id: number })[];
  datName: string;
}
