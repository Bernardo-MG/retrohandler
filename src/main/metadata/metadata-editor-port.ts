import type { MetadataPatch, MetadataUpdateMode } from '../../domain/services/metadata-update-data';
import type { RomMetadataDetails } from '../../contracts/metadata/rom-metadata';
import type { ReferenceCatalogues } from '../../domain/model/reference-catalogues';

export interface RomMetadataEditor {
  find(romId: string): RomMetadataDetails | null;
  listRomIds(systemId: string | null): string[];
  referenceCatalogues(): ReferenceCatalogues;
  update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): RomMetadataDetails;
}
