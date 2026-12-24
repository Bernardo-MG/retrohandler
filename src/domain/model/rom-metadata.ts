import { Company } from './company';
import type { Genre } from './genre';
import type { Region } from './region';
import type { Language } from './language';

export interface ReferenceCatalogues {
  genres: readonly Genre[];
  regions: readonly Region[];
  languages: readonly Language[];
}

/** Metadata owned by a ROM, independent of its title, version and physical files. */
export interface RomMetadataData {
  description: string | null;
  releaseDate: string | null;
  maxPlayers: number | null;
  genres: readonly string[];
  regions: readonly string[];
  languages: readonly string[];
  developers: readonly string[];
  publishers: readonly string[];
}

export class RomMetadata {
  private readonly data: Omit<RomMetadataData, 'developers' | 'publishers'>;
  public readonly developers: readonly Company[];
  public readonly publishers: readonly Company[];

  constructor(
    data: Omit<RomMetadataData, 'developers' | 'publishers'> & {
      developers: readonly (string | Company)[];
      publishers: readonly (string | Company)[];
    },
    catalogues: ReferenceCatalogues
  ) {
    const description = optionalMetadataText(data.description);
    const releaseDate = optionalMetadataText(data.releaseDate);
    if (releaseDate !== null && !RomMetadata.isReleaseDate(releaseDate)) {
      throw new Error('Invalid release date.');
    }
    if (data.maxPlayers !== null && !RomMetadata.isMaxPlayers(data.maxPlayers)) {
      throw new Error('Maximum players must be a positive integer.');
    }
    this.data = {
      description,
      releaseDate,
      maxPlayers: data.maxPlayers,
      genres: referenceCodes('genres', data.genres, catalogues.genres),
      regions: referenceCodes('regions', data.regions, catalogues.regions),
      languages: referenceCodes('languages', data.languages, catalogues.languages)
    };
    this.developers = Object.freeze(Company.selection(data.developers, 'developers'));
    this.publishers = Object.freeze(Company.selection(data.publishers, 'publishers'));
  }

  public toData(): RomMetadataData {
    return {
      ...this.data,
      genres: [...this.data.genres],
      regions: [...this.data.regions],
      languages: [...this.data.languages],
      developers: this.developers.map(({ name }) => name),
      publishers: this.publishers.map(({ name }) => name)
    };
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

export type MetadataUpdateMode = 'replace' | 'fill-missing';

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

/** Resolve a ROM's reference selection against the authoritative catalogue. */
function referenceCodes(
  field: 'genres' | 'regions' | 'languages',
  values: readonly string[],
  catalogue: readonly { code: string }[]
): readonly string[] {
  if (!Array.isArray(values)) {
    throw new Error(`Invalid ${field}.`);
  }
  const known = new Set(catalogue.map(({ code }) => code));
  const codes = [...new Set(values)];
  for (const code of codes) {
    if (!known.has(code)) {
      throw new Error(`Unknown ${field} code: ${String(code)}`);
    }
  }
  return codes;
}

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
