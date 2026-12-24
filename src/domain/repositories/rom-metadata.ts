import type { Rom } from '../model/rom';
import type { RomMetadata } from '../model/rom-metadata';
import type { MetadataPatch, MetadataUpdateMode } from '../services/metadata-update-data';

export interface RomMetadataRepository {
  find(romId: string): { rom: Rom; metadata: RomMetadata } | null;
  update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): { rom: Rom; metadata: RomMetadata };
}
