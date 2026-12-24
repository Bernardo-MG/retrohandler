import {
  METADATA_FIELDS,
  type MetadataField,
  type MetadataPatch
} from '../../../domain/services/metadata-update-data';
import { RomMetadata } from '../../../domain/model/rom-metadata';
import type { ReferenceCatalogues } from '../../../domain/model/reference-catalogues';
import type { ProviderMetadata } from '../../../contracts/plugins/metadata';
import { Company } from '../../../domain/model/company';

function text(value: unknown): string | undefined {
  return typeof value === 'string' && !value.includes('\0') ? value.trim() || undefined : undefined;
}

function companies(values: readonly string[] | undefined): string[] {
  const names = new Map<string, string>();
  for (const value of values ?? []) {
    const name = text(value);
    if (name) {
      const { name: normalized, key } = new Company(null, name);
      if (!names.has(key)) {
        names.set(key, normalized);
      }
    }
  }
  return [...names.values()];
}

function codes(values: readonly string[] | undefined, references: readonly { code: string }[]): string[] {
  const known = new Set(references.map(({ code }) => code));
  return [...new Set((values ?? []).filter((value) => known.has(value)))];
}

/** A provider may supply incomplete data. Never use absent values to clear a user's fields. */
export function providerMetadataPatch(
  candidate: ProviderMetadata,
  references: ReferenceCatalogues,
  fields: readonly MetadataField[] = METADATA_FIELDS
): MetadataPatch {
  if (fields.some((field) => !METADATA_FIELDS.includes(field))) {
    throw new Error('Unknown metadata field.');
  }
  const date = text(candidate.released);
  const values: MetadataPatch = {
    title: text(candidate.title),
    version: text(candidate.version),
    description: text(candidate.description),
    releaseDate: date && RomMetadata.isReleaseDate(date) ? date : undefined,
    maxPlayers: RomMetadata.isMaxPlayers(candidate.maxPlayers) ? candidate.maxPlayers : undefined,
    genres: codes(candidate.genres, references.genres),
    regions: codes(candidate.regions, references.regions),
    languages: codes(candidate.languages, references.languages),
    developers: companies(candidate.developers),
    publishers: companies(candidate.publishers)
  };
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = values[field];
      return value !== undefined && value !== null && (!Array.isArray(value) || value.length > 0)
        ? [[field, value]]
        : [];
    })
  );
}
