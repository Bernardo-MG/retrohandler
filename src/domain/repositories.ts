import type { CollectionRom, DiscoveredRom } from './collection';
import type {
  ArtworkType,
  CollectionMetadata,
  MetadataPatch,
  MetadataUpdateMode,
  ReferenceCatalogues,
  RomArtwork
} from './metadata';
import type {
  CollectionDat,
  DatCatalogueReceipt,
  InspectionTarget,
  FileInspection,
  StoredContent,
  StoredDatGame,
  ContentMatch
} from './identification';

export interface CollectionRegistration {
  register(discoveries: readonly DiscoveredRom[]): CollectionRom[];
}

export interface CollectionMetadataRepository {
  find(romId: string): CollectionMetadata | null;
  listRomIds(systemId: string | null): string[];
  referenceCatalogues(): ReferenceCatalogues;
  update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): CollectionMetadata;
}

export interface CollectionArtworkRepository {
  list(romId: string): RomArtwork[];
  assign(romId: string, type: ArtworkType, filename: string, mode?: MetadataUpdateMode): boolean;
  remove(romId: string, type: ArtworkType): boolean;
  getReferencedArtworkIds(): Set<string>;
}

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
