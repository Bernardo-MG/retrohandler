import { useState } from 'react';
import { useSettings, type SettingsPanelProps } from './useSettings';
const _sections = ['Systems', 'Plugins', 'Storage'] as const;

export function useSettingsPanelView(props: SettingsPanelProps) {
  const [section, setSection] = useState<(typeof _sections)[number]>('Systems');
  const model = useSettings(props);
  const {
    onClose,
    storage,
    storageLoading,
    storageError,
    notice,
    busy,
    systems,
    plugins,
    refreshStorage,
    cleanup,
    clearCatalogue,
    openStorageFolder
  } = model;
  const dirty = systems.dirty || plugins.dirty;

  function close() {
    if (!dirty || window.confirm('Discard unsaved configuration changes?')) {
      onClose();
    }
  }

  return {
    section,
    setSection,
    storage,
    storageLoading,
    storageError,
    notice,
    busy,
    systems,
    plugins,
    refreshStorage,
    cleanup,
    clearCatalogue,
    openStorageFolder,
    dirty,
    close
  };
}
