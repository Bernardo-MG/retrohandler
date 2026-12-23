import type { FileInspection } from '../../domain/model/rom-file';
import type { InspectionTarget, StoredContent } from '../../domain/services/inspection-evidence';
import type { DatCatalogueReceipt } from '../../contracts/collection-identification';
import type { CollectionDat, StoredDatGame } from '../../domain/services/dat-definition';
import type { ContentMatch } from '../../domain/model/dat-match';

export interface CollectionIdentificationRepository {
  importDat(dat: CollectionDat, replaceExisting: boolean): DatCatalogueReceipt | null;
  removeDat(id: number): boolean;
  listDats(): DatCatalogueReceipt[];
  targetsForRom(romId: string): InspectionTarget[];
  targetsForSystem(systemId: string): InspectionTarget[];
  findTarget(fileId: number): InspectionTarget | null;
  saveInspection(target: InspectionTarget, inspection: FileInspection): void;
  contentsForRom(romId: string): StoredContent[];
  matchesForRom(romId: string): ContentMatch[];
  definitionsForRom(romId: string): StoredDatGame[];
  findDefinition(id: number): StoredDatGame | null;
}
