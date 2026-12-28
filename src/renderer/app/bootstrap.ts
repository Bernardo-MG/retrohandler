import type { SettingsSnapshot } from '../../contracts/settings/settings';
import { defaultSettings } from '../../contracts/settings/default-settings';
import { desktopApi } from '../api/desktop-api';

export async function initializeApplication(): Promise<SettingsSnapshot> {
  let initial: SettingsSnapshot;
  try {
    initial = await desktopApi().getSettings();
  } catch (reason) {
    initial = {
      settings: defaultSettings(),
      warning: `Could not load application preferences: ${String(reason)}`
    };
  }
  return initial;
}
