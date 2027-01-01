import type { DatCatalogueDefinition, DatCatalogueSummary } from '../model/dat-catalogue';

export interface DatCatalogueRepository {
  importDat(
    dat: DatCatalogueDefinition,
    systemId: string,
    replaceExisting: boolean
  ): DatCatalogueSummary | null;
  assignSystem(id: number, systemId: string): boolean;
  renameDat(id: number, name: string): boolean;
  removeDat(id: number): boolean;
  listDats(): DatCatalogueSummary[];
}
