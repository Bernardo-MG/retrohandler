import type { DatEntryDefinition } from '../domain/model/dat-catalogue';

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

export interface DatCoverage {
  verified: number;
  unmatched: number;
}

export interface DatDefinitionDetails {
  id: number;
  datId: number;
  name: string;
  parentId: number | null;
  metadata?: Readonly<Record<string, string>>;
  entries: (DatEntryDefinition & { id: number })[];
}
