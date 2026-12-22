import type { MetadataPatch, MetadataUpdateMode, CollectionMetadata } from '../model/rom-metadata';
import type { ReferenceCatalogues } from '../model/reference-value';

export interface CollectionMetadataRepository {
  find(romId: string): CollectionMetadata | null;
  listRomIds(systemId: string | null): string[];
  referenceCatalogues(): ReferenceCatalogues;
  update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): CollectionMetadata;
}
