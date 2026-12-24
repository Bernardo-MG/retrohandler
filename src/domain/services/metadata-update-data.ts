import type { RomMetadataData } from '../model/rom-metadata';

export type MetadataUpdateMode = 'replace' | 'fill-missing';

export type MetadataValues = RomMetadataData & { title: string; version: string | null };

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
] as const satisfies readonly (keyof MetadataValues)[];

export type MetadataField = (typeof METADATA_FIELDS)[number];

export type MetadataPatch = Partial<MetadataValues>;
