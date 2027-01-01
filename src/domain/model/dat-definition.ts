import type { DatEntryDefinition } from './dat-catalogue';

/** Read projection enriched with the catalogue display name. */
export interface DatGameComparisonInput {
  id: number;
  datId: number;
  name: string;
  parentId: number | null;
  metadata?: Readonly<Record<string, string>>;
  entries: (DatEntryDefinition & { id: number })[];
  datName: string;
}
