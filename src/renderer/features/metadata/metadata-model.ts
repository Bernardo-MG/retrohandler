import type { LibraryEntry } from '../../../shared';
import type { GameMetadata, GameMetadataInput } from '../../../contracts/metadata';
import type { RegistryIdentity } from '../../../contracts/registry-identity';

export type MetadataField = keyof Pick<
  GameMetadataInput,
  'title' | 'description' | 'released' | 'developer' | 'publisher' | 'genre'
>;

/** Match catalogue maintenance to the selected metadata provider in the editor only. */
export function findCatalogueProvider(
  catalogues: readonly RegistryIdentity[],
  providerId: string
): RegistryIdentity | undefined {
  return catalogues.find((entry) => entry.id === providerId);
}

export function initialMetadata(entry: LibraryEntry): Omit<GameMetadata, 'source' | 'relativePath'> {
  return (
    entry.metadata ?? {
      title: entry.identifiedTitle || entry.name,
      description: '',
      released: '',
      developer: '',
      publisher: '',
      genre: '',
      provider: 'manual',
      providerId: null,
      providerSlug: null,
      artworkId: null
    }
  );
}

export function cleanTitle(entry: LibraryEntry): string {
  return (entry.identifiedTitle || entry.name).replace(/\s*[([][^)\]]*[)\]]/g, '').trim();
}

/** Manual edits retain artwork, but no longer imply a verified provider match. */
export function manualMetadata(form: GameMetadataInput, systemOverride: string): GameMetadataInput {
  return {
    ...form,
    systemOverride: systemOverride.trim() || null,
    provider: 'manual',
    providerId: null,
    providerSlug: null
  };
}
