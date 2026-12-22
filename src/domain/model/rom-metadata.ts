import type { RomData } from './rom';

/** Descriptive metadata independent of ROM identity and reference associations. */
export interface RomMetadataData {
  description: string | null;
  releaseDate: string | null;
  maxPlayers: number | null;
}

export class RomMetadata {
  private readonly data: RomMetadataData;

  constructor(data: RomMetadataData) {
    const description = optionalMetadataText(data.description);
    const releaseDate = optionalMetadataText(data.releaseDate);
    if (releaseDate !== null && !RomMetadata.isReleaseDate(releaseDate)) {
      throw new Error('Invalid release date.');
    }
    if (data.maxPlayers !== null && !RomMetadata.isMaxPlayers(data.maxPlayers)) {
      throw new Error('Maximum players must be a positive integer.');
    }
    this.data = { description, releaseDate, maxPlayers: data.maxPlayers };
  }

  public toData(): RomMetadataData {
    return { ...this.data };
  }

  /** Validate calendar dates without silently converting an invalid day or losing precision. */
  public static isReleaseDate(value: string): boolean {
    const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
    if (!match) {
      return false;
    }
    const year = Number(match[1]);
    if (year === 0) {
      return false;
    }
    if (match[2] === undefined) {
      return true;
    }
    const month = Number(match[2]);
    if (month < 1 || month > 12) {
      return false;
    }
    if (match[3] === undefined) {
      return true;
    }
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const day = Number(match[3]);
    return day >= 1 && day <= days[month - 1];
  }

  public static isMaxPlayers(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
  }
}

/** Editable metadata projection, including ROM properties and reference codes/names. */
export interface CollectionMetadataFields extends RomMetadataData, Pick<RomData, 'title' | 'version'> {
  genres: readonly string[];
  regions: readonly string[];
  languages: readonly string[];
  developers: readonly string[];
  publishers: readonly string[];
}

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
] as const satisfies readonly (keyof CollectionMetadataFields)[];

export type MetadataField = (typeof METADATA_FIELDS)[number];

export type MetadataPatch = Partial<CollectionMetadataFields>;

export type MetadataUpdateMode = 'replace' | 'fill-missing';

export interface CollectionMetadata extends CollectionMetadataFields {
  romId: string;
  systemId: string;
  entryName: string;
}

/** Null is the only persisted representation of unknown optional text. */
export function optionalMetadataText(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.includes('\0')) {
    throw new Error('Invalid metadata text.');
  }
  return value.trim() || null;
}
