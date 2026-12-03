import { useEffect } from 'react';
import type { LibraryEntry } from '../../../shared';
import type { MetadataPreferences } from '../../../contracts/settings';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { useCapabilityPlugins } from '../plugins/useCapabilityPlugins';
import { MetadataController } from './MetadataController';
import { findCatalogueProvider } from './metadata-model';

export interface MetadataPanelProps {
  entry: LibraryEntry;
  onClose(): void;
  onSaved(): void;
  preferences: MetadataPreferences;
}

export function useMetadata({ entry, onClose, onSaved, preferences }: MetadataPanelProps) {
  const [controller, state] = useControllerState(
    () => new MetadataController(desktopApi(), entry, preferences)
  );

  const metadataDiscovery = useCapabilityPlugins(desktopApi().listMetadataProviders);
  const artworkDiscovery = useCapabilityPlugins(desktopApi().listArtworkProviders);
  const catalogueDiscovery = useCapabilityPlugins(desktopApi().listMetadataCatalogueProviders);
  const metadataProviders = metadataDiscovery.plugins;
  const artworkProviders = artworkDiscovery.plugins;
  const discovery = {
    loading: metadataDiscovery.loading || artworkDiscovery.loading || catalogueDiscovery.loading,
    error: [metadataDiscovery.error, artworkDiscovery.error, catalogueDiscovery.error]
      .filter(Boolean)
      .join('; ')
  };
  const metadataProviderId =
    metadataProviders.find((plugin) => plugin.id === state.metadataProviderId)?.id ??
    metadataProviders[0]?.id ??
    '';
  const catalogue = findCatalogueProvider(catalogueDiscovery.plugins, metadataProviderId);
  const artworkProviderId =
    artworkProviders.find((plugin) => plugin.id === state.artworkProviderId)?.id ??
    artworkProviders[0]?.id ??
    '';

  // The controller preserves draft edits when the same game's library row refreshes.
  useEffect(
    function resetForNewGame() {
      controller.resetForNewGame(entry);
    },
    [controller, entry]
  );
  useEffect(() => controller.connect(), [controller]);
  useEffect(
    function handleEscape() {
      function onKeyDown(event: KeyboardEvent) {
        if (event.key === 'Escape' && !controller.getSnapshot().busy) {
          onClose();
        }
      }
      document.addEventListener('keydown', onKeyDown);
      return () => document.removeEventListener('keydown', onKeyDown);
    },
    [controller, onClose]
  );

  return {
    ...state,
    entry,
    onClose: () => {
      if (!controller.getSnapshot().busy) {
        onClose();
      }
    },
    preferences,
    metadataProviders,
    artworkProviders,
    metadataProviderId,
    artworkProviderId,
    discovery,
    selectMetadataProvider: controller.selectMetadataProvider,
    selectArtworkProvider: controller.selectArtworkProvider,
    catalogue,
    toggleArtworkSearch: controller.toggleArtworkSearch,
    set: controller.set,
    setSystemOverride: controller.setSystemOverride,
    setQuery: controller.setQuery,
    setCoverQuery: controller.setCoverQuery,
    search: () => controller.search(entry, metadataProviderId),
    apply: (id: string) => controller.apply(entry, id, onSaved, metadataProviderId),
    downloadCatalogue: () => (catalogue ? controller.downloadCatalogue(catalogue.id) : Promise.resolve()),
    importCatalogue: () => (catalogue ? controller.importCatalogue(catalogue.id) : Promise.resolve()),
    cancelCatalogueUpdate: controller.cancelCatalogueUpdate,
    artwork: () => controller.artwork(entry, artworkProviderId),
    selectCover: controller.selectCover,
    save: () => controller.save(entry, onSaved)
  };
}

export type MetadataViewModel = ReturnType<typeof useMetadata>;
