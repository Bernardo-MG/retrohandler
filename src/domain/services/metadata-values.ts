import { type RomMetadataData, optionalMetadataText, RomMetadata } from '../model/rom-metadata';
import {
  type MetadataValues,
  type MetadataPatch,
  METADATA_FIELDS,
  type MetadataUpdateMode
} from '../model/metadata-update-data';
import type { ReferenceCatalogues } from '../model/reference-catalogues';
import { Rom } from '../model/rom';

type AssociationField = 'genres' | 'regions' | 'languages' | 'developers' | 'publishers';

/** Select an explicitly supplied value according to the metadata update policy. */
export function shouldUpdateMetadata(input: unknown, missing: boolean, mode: MetadataUpdateMode): boolean {
  return input !== undefined && (mode === 'replace' || missing);
}

export function resolveMetadataUpdate(
  rom: Rom,
  current: MetadataValues,
  patch: Partial<MetadataValues>,
  mode: MetadataUpdateMode,
  catalogues: ReferenceCatalogues
): { values: MetadataValues; associations: Partial<Pick<RomMetadataData, AssociationField>> } {
  validateMetadataUpdate(patch, mode);
  const title =
    patch.title !== undefined && shouldUpdateMetadata(patch.title, false, mode)
      ? optionalMetadataText(patch.title)
      : current.title;
  const version = textValue(current.version, patch.version, mode);
  const description = textValue(current.description, patch.description, mode);
  const releaseDate = textValue(current.releaseDate, patch.releaseDate, mode);
  const maxPlayers =
    patch.maxPlayers !== undefined &&
    shouldUpdateMetadata(patch.maxPlayers, current.maxPlayers === null, mode)
      ? patch.maxPlayers
      : current.maxPlayers;
  const selected: AssociationField[] = [];
  const association = (field: AssociationField): readonly string[] => {
    const input = patch[field];
    if (input !== undefined && shouldUpdateMetadata(input, current[field].length === 0, mode)) {
      selected.push(field);
      return input;
    }
    return current[field];
  };
  const metadata = new RomMetadata(
    {
      description,
      releaseDate,
      maxPlayers,
      genres: association('genres'),
      regions: association('regions'),
      languages: association('languages'),
      developers: association('developers'),
      publishers: association('publishers')
    },
    catalogues
  );
  rom.updateTitleAndVersion(title ?? '', version);
  const updated = rom.toData();
  const values = { title: updated.title, version: updated.version, ...metadata.toData() };
  const associations: Partial<Pick<RomMetadataData, AssociationField>> = {};
  for (const field of selected) {
    associations[field] = values[field];
  }
  return { values, associations };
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

export function validateMetadataUpdate(patch: MetadataPatch, mode: MetadataUpdateMode): void {
  if (mode !== 'replace' && mode !== 'fill-missing') {
    throw new Error('Invalid metadata update mode.');
  }
  if (Object.keys(patch).some((field) => !METADATA_FIELDS.some((allowed) => allowed === field))) {
    throw new Error('Unknown metadata field.');
  }
}
