import type { SettingsApi } from '../../contracts/desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createSettingsApi(client: IpcClient): SettingsApi {
  return {
    getSettings: () => client.invoke('getSettings'),
    saveSettings: (patch) => client.invoke('saveSettings', patch),
    resetSettings: () => client.invoke('resetSettings'),
    openStorageFolder: () => client.invoke('openStorageFolder'),
    getStorageInfo: () => client.invoke('getStorageInfo'),
    cleanupArtworkCache: () => client.invoke('cleanupArtworkCache')
  };
}
