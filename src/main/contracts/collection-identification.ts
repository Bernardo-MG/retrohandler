import type { FileInspection } from '../../domain/model/rom-file';
import type { InspectionTarget, RomContentComparisonInput } from '../../domain/services/inspection-evidence';
import type { DatCatalogueReceipt } from '../../contracts/collection-identification';
import type { DatCatalogueDefinition, DatGameComparisonInput } from '../../domain/services/dat-definition';
import type { ContentMatch } from '../../domain/model/dat-match';

export interface CollectionIdentificationRepository {
  importDat(dat: DatCatalogueDefinition, replaceExisting: boolean): DatCatalogueReceipt | null;
  removeDat(id: number): boolean;
  listDats(): DatCatalogueReceipt[];
  targetsForRom(romId: string): InspectionTarget[];
  targetsForSystem(systemId: string): InspectionTarget[];
  findTarget(fileId: number): InspectionTarget | null;
  saveInspection(target: InspectionTarget, inspection: FileInspection): void;
  contentsForRom(romId: string): RomContentComparisonInput[];
  matchesForRom(romId: string): ContentMatch[];
  definitionsForRom(romId: string): DatGameComparisonInput[];
  findDefinition(id: number): DatGameComparisonInput | null;
}
