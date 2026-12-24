import type { RomArtworkData } from '../domain/model/rom-artwork';
import type { MetadataUpdateMode, RomMetadataData } from '../domain/model/rom-metadata';
import type { RomData } from '../domain/model/rom';
export type { RomArtworkData, ArtworkType } from '../domain/model/rom-artwork';
export { ARTWORK_TYPES } from '../domain/model/rom-artwork';
export type { MetadataUpdateMode } from '../domain/model/rom-metadata';

export type { ReferenceCatalogues } from '../domain/model/rom-metadata';

/** Editable metadata projection, including ROM properties and reference codes/names. */
export type RomMetadataFields = RomMetadataData & Pick<RomData, 'title' | 'version'>;

export const METADATA_FIELDS = [
  'title',
  'version',
  'description',
  'releaseDate',
  'maxPlayers',
  'genres',
  'regions',
  'languages',
  'developers',
  'publishers'
] as const satisfies readonly (keyof RomMetadataFields)[];

export type MetadataField = (typeof METADATA_FIELDS)[number];

export type MetadataPatch = Partial<RomMetadataFields>;

export interface RomMetadataDetails extends RomMetadataFields {
  romId: string;
  systemId: string;
  entryName: string;
}

export interface ArtworkCandidate extends RomArtworkData {
  title: string;
}

export function validateMetadataUpdate(patch: MetadataPatch, mode: MetadataUpdateMode): void {
  if (mode !== 'replace' && mode !== 'fill-missing') {
    throw new Error('Invalid metadata update mode.');
  }
  if (Object.keys(patch).some((field) => !METADATA_FIELDS.some((allowed) => allowed === field))) {
    throw new Error('Unknown metadata field.');
  }
}
