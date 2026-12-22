import {
  METADATA_FIELDS,
  type CollectionMetadataFields,
  type MetadataPatch,
  type MetadataUpdateMode
} from '../model/rom-metadata';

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

/** Validate calendar dates without silently converting an invalid day or losing precision. */
export function isReleaseDate(value: string): boolean {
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

export function isMaxPlayers(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Compare normalized Unicode spellings, keeping the display name of the first occurrence. */
export function companyName(value: string): string {
  const name = optionalMetadataText(value)?.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (!name) {
    throw new Error('Company name must not be empty.');
  }
  return name;
}

export function companyKey(name: string): string {
  return companyName(name).toLowerCase().normalize('NFKC');
}

export function validateMetadataUpdate(patch: MetadataPatch, mode: MetadataUpdateMode): void {
  if (mode !== 'replace' && mode !== 'fill-missing') {
    throw new Error('Invalid metadata update mode.');
  }
  if (Object.keys(patch).some((field) => !METADATA_FIELDS.some((allowed) => allowed === field))) {
    throw new Error('Unknown metadata field.');
  }
}

export function resolveMetadataScalars(
  current: CollectionMetadataFields,
  patch: MetadataPatch,
  mode: MetadataUpdateMode
): Pick<CollectionMetadataFields, 'title' | 'version' | 'description' | 'releaseDate' | 'maxPlayers'> {
  const title =
    patch.title !== undefined && mode === 'replace' ? optionalMetadataText(patch.title) : current.title;
  if (!title) {
    throw new Error('ROM title must not be empty.');
  }
  const version = textValue(current.version, patch.version, mode);
  const description = textValue(current.description, patch.description, mode);
  const releaseDate = textValue(current.releaseDate, patch.releaseDate, mode);
  if (releaseDate !== null && !isReleaseDate(releaseDate)) {
    throw new Error('Invalid release date.');
  }
  const maxPlayers =
    patch.maxPlayers !== undefined && (mode === 'replace' || current.maxPlayers === null)
      ? patch.maxPlayers
      : current.maxPlayers;
  if (maxPlayers !== null && !isMaxPlayers(maxPlayers)) {
    throw new Error('Maximum players must be a positive integer.');
  }
  return { title, version, description, releaseDate, maxPlayers };
}

function textValue(
  current: string | null,
  input: string | null | undefined,
  mode: MetadataUpdateMode
): string | null {
  return input !== undefined && (mode === 'replace' || current === null)
    ? optionalMetadataText(input)
    : current;
}
