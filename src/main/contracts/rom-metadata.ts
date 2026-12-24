import type {
  MetadataPatch,
  MetadataUpdateMode,
  RomMetadataDetails,
  ReferenceCatalogues
} from '../../contracts/rom-metadata';

export interface RomMetadataRepository {
  find(romId: string): RomMetadataDetails | null;
  listRomIds(systemId: string | null): string[];
  referenceCatalogues(): ReferenceCatalogues;
  update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): RomMetadataDetails;
}
