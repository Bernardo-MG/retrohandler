import {
  type RomMetadataData,
  type MetadataUpdateMode,
  optionalMetadataText,
  RomMetadata
} from '../model/rom-metadata';
import { Rom, type RomData } from '../model/rom';

type MetadataScalars = RomMetadataData & Pick<RomData, 'title' | 'version'>;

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
  current: MetadataScalars,
  patch: Partial<MetadataScalars>,
  mode: MetadataUpdateMode
): MetadataScalars {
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
