import type {
  CollectionDat,
  DatCatalogueReceipt,
  InspectionTarget,
  FileInspection,
  StoredContent,
  StoredDatGame,
  ContentMatch
} from '../../contracts/collection-identification';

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
