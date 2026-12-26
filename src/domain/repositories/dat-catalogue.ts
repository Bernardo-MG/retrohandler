import type { DatCatalogueDefinition, DatCatalogueSummary } from '../model/dat-catalogue';

export interface DatCatalogueRepository {
  importDat(
    dat: DatCatalogueDefinition,
    systemId: string,
    replaceExisting: boolean
  ): DatCatalogueSummary | null;
  removeDat(id: number): boolean;
  listDats(): DatCatalogueSummary[];
}
