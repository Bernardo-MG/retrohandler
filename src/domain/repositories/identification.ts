import type { InspectionTarget, FileInspection } from '../model/rom-file';
import type { StoredContent } from '../model/rom-content';
import type { CollectionDat, DatCatalogueReceipt } from '../model/dat-catalogue';
import type { StoredDatGame } from '../model/dat-game';
import type { ContentMatch } from '../model/dat-match';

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
