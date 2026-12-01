import { useEffect } from 'react';
import type { LibraryEntry, MetadataPreferences } from '../../../shared';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { useCapabilityPlugins } from '../plugins/useCapabilityPlugins';
import { MetadataController } from './MetadataController';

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

  const discovery = useCapabilityPlugins();
  const metadataProviders = discovery.plugins.filter((plugin) => plugin.capabilities.includes('metadata'));
  const artworkProviders = discovery.plugins.filter((plugin) => plugin.capabilities.includes('artwork'));
  const metadataProviderId =
    metadataProviders.find((plugin) => plugin.id === state.metadataProviderId)?.id ??
    metadataProviders[0]?.id ??
    '';
  const actions = metadataProviders.find((plugin) => plugin.id === metadataProviderId)?.actions ?? [];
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
        if (event.key === 'Escape') {
          onClose();
        }
      }
      document.addEventListener('keydown', onKeyDown);
      return () => document.removeEventListener('keydown', onKeyDown);
    },
    [onClose]
  );

  return {
    ...state,
    entry,
    onClose,
    preferences,
    metadataProviders,
    artworkProviders,
    metadataProviderId,
    artworkProviderId,
    discovery,
    selectMetadataProvider: controller.selectMetadataProvider,
    selectArtworkProvider: controller.selectArtworkProvider,
    actions,
    toggleArtworkSearch: controller.toggleArtworkSearch,
    set: controller.set,
    setSystemOverride: controller.setSystemOverride,
    setQuery: controller.setQuery,
    setCoverQuery: controller.setCoverQuery,
    search: () => controller.search(entry, metadataProviderId),
    apply: (id: string) => controller.apply(entry, id, onSaved, metadataProviderId),
    runPluginAction: (actionId: string) => controller.runPluginAction(metadataProviderId, actionId),
    cancelPluginAction: controller.cancelPluginAction,
    artwork: (refresh = false) => controller.artwork(entry, refresh, artworkProviderId),
    selectCover: controller.selectCover,
    save: () => controller.save(entry, onSaved)
  };
}

export type MetadataViewModel = ReturnType<typeof useMetadata>;
