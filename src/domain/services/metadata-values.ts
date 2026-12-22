import {
  METADATA_FIELDS,
  type CollectionMetadataFields,
  type MetadataPatch,
  type MetadataUpdateMode,
  optionalMetadataText,
  isReleaseDate,
  isMaxPlayers
} from '../model/rom-metadata';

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
