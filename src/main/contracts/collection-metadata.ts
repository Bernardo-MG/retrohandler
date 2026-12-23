import {
  METADATA_FIELDS,
  type MetadataPatch,
  type MetadataUpdateMode,
  type CollectionMetadata,
  type ReferenceCatalogues
} from '../../contracts/collection-metadata';

export interface CollectionMetadataRepository {
  find(romId: string): CollectionMetadata | null;
  listRomIds(systemId: string | null): string[];
  referenceCatalogues(): ReferenceCatalogues;
  update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): CollectionMetadata;
}

export function validateMetadataUpdate(patch: MetadataPatch, mode: MetadataUpdateMode): void {
  if (mode !== 'replace' && mode !== 'fill-missing') {
    throw new Error('Invalid metadata update mode.');
  }
  if (Object.keys(patch).some((field) => !METADATA_FIELDS.some((allowed) => allowed === field))) {
    throw new Error('Unknown metadata field.');
  }
}
