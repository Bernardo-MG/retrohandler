import type { GameMetadataInput, LibraryEntry } from '../../../shared';
import type { PluginActionInfo } from '../../../contracts/plugins/contracts';
import { metadataCatalogueActionIds } from '../../../contracts/plugins/metadata-catalogue';

export type MetadataField = keyof Pick<
  GameMetadataInput,
  'title' | 'description' | 'released' | 'developer' | 'publisher' | 'genre'
>;

/** Only catalogue operations belong in the metadata editor; other actions are not metadata commands. */
export function availableCatalogueOperations(actions: readonly PluginActionInfo[] | undefined) {
  return {
    download: actions?.find((action) => action.id === metadataCatalogueActionIds.download),
    import: actions?.find((action) => action.id === metadataCatalogueActionIds.import)
  };
}

export function initialMetadata(entry: LibraryEntry): GameMetadataInput {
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
