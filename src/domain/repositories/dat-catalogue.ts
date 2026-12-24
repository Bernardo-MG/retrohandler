import type { DatCatalogueDefinition } from '../model/dat-catalogue';

export interface DatCatalogueSummary {
  id: number;
  name: string;
  games: number;
  entries: number;
}

export interface DatCatalogueRepository {
  importDat(dat: DatCatalogueDefinition, replaceExisting: boolean): DatCatalogueSummary | null;
  removeDat(id: number): boolean;
  listDats(): DatCatalogueSummary[];
}
