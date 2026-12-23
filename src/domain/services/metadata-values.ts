import {
  METADATA_FIELDS,
  type CollectionMetadataFields,
  type MetadataPatch,
  type MetadataUpdateMode,
  optionalMetadataText,
  RomMetadata
} from '../model/rom-metadata';
import { Rom } from '../model/rom';

export function validateMetadataUpdate(patch: MetadataPatch, mode: MetadataUpdateMode): void {
  if (mode !== 'replace' && mode !== 'fill-missing') {
    throw new Error('Invalid metadata update mode.');
  }
  if (Object.keys(patch).some((field) => !METADATA_FIELDS.some((allowed) => allowed === field))) {
    throw new Error('Unknown metadata field.');
  }
}

/** Select an explicitly supplied value according to the metadata update policy. */
export function shouldUpdateMetadata(
  input: unknown,
  missing: boolean,
  mode: MetadataUpdateMode
): boolean {
  return input !== undefined && (mode === 'replace' || missing);
}

export function resolveMetadataScalars(
  rom: Rom,
  current: CollectionMetadataFields,
  patch: MetadataPatch,
  mode: MetadataUpdateMode
): Pick<CollectionMetadataFields, 'title' | 'version' | 'description' | 'releaseDate' | 'maxPlayers'> {
  const title =
    patch.title !== undefined && shouldUpdateMetadata(patch.title, false, mode)
      ? optionalMetadataText(patch.title)
      : current.title;
  const version = textValue(current.version, patch.version, mode);
  const description = textValue(current.description, patch.description, mode);
  const releaseDate = textValue(current.releaseDate, patch.releaseDate, mode);
  const maxPlayers =
    patch.maxPlayers !== undefined && shouldUpdateMetadata(patch.maxPlayers, current.maxPlayers === null, mode)
      ? patch.maxPlayers
      : current.maxPlayers;
  const metadata = new RomMetadata({ description, releaseDate, maxPlayers });
  rom.updateTitleAndVersion(title ?? '', version);
  const updated = rom.toData();
  return { title: updated.title, version: updated.version, ...metadata.toData() };
}

function textValue(
  current: string | null,
  input: string | null | undefined,
  mode: MetadataUpdateMode
): string | null {
  return input !== undefined && shouldUpdateMetadata(input, current === null, mode)
    ? optionalMetadataText(input)
    : current;
}
