import type { DatEntryDefinition, DatEntry } from './dat-entry';

export interface DatGameDefinition {
  name: string;
  parent: string | null;
  entries: readonly DatEntryDefinition[];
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
