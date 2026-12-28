import { useEffect } from 'react';
import type { AppSettings } from '../../contracts/settings/settings';
import { desktopApi } from '../api/desktop-api';
import { useControllerState } from '../hooks/useControllerState';
import { useCapabilityPlugins } from '../plugins/useCapabilityPlugins';
import { SettingsController } from './SettingsController';
import { useSystemManagement } from '../systems/useSystemManagement';
import { usePluginManagement } from '../plugins/usePluginManagement';

export interface SettingsPanelProps {
  readonly settings: AppSettings;
  onClose(): void;
  onSaved(settings: AppSettings): void;
}

export function useSettings({ settings, onClose, onSaved }: SettingsPanelProps) {
  const [controller, state] = useControllerState(() => new SettingsController(desktopApi(), settings));
  const systems = useSystemManagement();
  const plugins = usePluginManagement();

  const busy = state.busy || systems.busy || plugins.busy;

  const metadataDiscovery = useCapabilityPlugins(desktopApi().listMetadataProviders);
  const artworkDiscovery = useCapabilityPlugins(desktopApi().listArtworkProviders);

  useEffect(
    function loadStorage() {
      const request = new AbortController();
      void controller.refreshStorage(request.signal);
      return () => request.abort();
    },
    [controller]
  );

  function close() {
    if (!busy && !controller.getSnapshot().busy) {
      onClose();
    }
  }

  return {
    ...state,
    busy,
    systems,
    plugins,
    metadataProviders: metadataDiscovery.plugins,
    artworkProviders: artworkDiscovery.plugins,
    onClose: close,
    mappings: Object.entries(state.draft.export.overrides).sort(([a], [b]) => a.localeCompare(b)),
    updateLibrary: controller.updateLibrary,
    clearFilters: controller.clearFilters,
    chooseDestination: controller.chooseDestination,
    removeMapping: controller.removeMapping,
    refreshStorage: () => controller.refreshStorage(),
    cleanup: controller.cleanup,
    clearCatalogue: controller.clearCatalogue,
    openStorageFolder: controller.openStorageFolder,
    save: () => controller.save(onSaved),
    reset: () => controller.reset(onSaved),
    clearDestination: controller.clearDestination,
    changeArtwork: controller.changeArtwork,
    clearMappings: controller.clearMappings,
    changeMetadataStart: controller.changeMetadataStart,
    changeMetadataArtwork: controller.changeMetadataArtwork,
    requestReset: controller.requestReset,
    cancelReset: controller.cancelReset
  };
}

export type SettingsViewModel = ReturnType<typeof useSettings>;
