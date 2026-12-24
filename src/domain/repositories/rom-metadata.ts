import type { Rom } from '../model/rom';
import type { RomMetadata, MetadataPatch, MetadataUpdateMode } from '../model/rom-metadata';

export interface RomMetadataRepository {
  find(romId: string): { rom: Rom; metadata: RomMetadata } | null;
  update(romId: string, patch: MetadataPatch, mode?: MetadataUpdateMode): { rom: Rom; metadata: RomMetadata };
}
