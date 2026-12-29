import { useEffect } from 'react';
import { desktopApi } from '../api/desktop-api';
import { useControllerState } from '../hooks/useControllerState';
import { SettingsController } from './SettingsController';
import { useSystemManagement } from '../systems/useSystemManagement';
import { usePluginManagement } from '../plugins/usePluginManagement';

export interface SettingsPanelProps {
  onClose(): void;
}

export function useSettings({ onClose }: SettingsPanelProps) {
  const [controller, state] = useControllerState(() => new SettingsController(desktopApi()));
  const systems = useSystemManagement();
  const plugins = usePluginManagement();

  const busy = state.busy || systems.busy || plugins.busy;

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
    onClose: close,
    refreshStorage: () => controller.refreshStorage(),
    cleanup: controller.cleanup,
    clearCatalogue: controller.clearCatalogue,
    openStorageFolder: controller.openStorageFolder
  };
}
