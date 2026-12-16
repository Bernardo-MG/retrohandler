import type {
  ArtworkType,
  CollectionMetadata,
  MetadataPatch,
  MetadataUpdateMode,
  ReferenceCatalogues,
  RomArtwork
} from '../../contracts/collection-metadata';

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
