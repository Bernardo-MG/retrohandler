import type { DatEntryDefinition } from '../model/dat-catalogue';

/** Read projection enriched with the catalogue display name. */
export interface DatGameComparisonInput {
  id: number;
  datId: number;
  name: string;
  parentId: number | null;
  entries: (DatEntryDefinition & { id: number })[];
  datName: string;
}
