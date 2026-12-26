import { useEffect, useSyncExternalStore } from 'react';
import type { SettingsSnapshot } from '../../contracts/settings/settings';
import { desktopApi } from '../api/desktop-api';
import { useControllerState } from '../hooks/useControllerState';
import { LibraryController } from './LibraryController';
import { watchTheme } from '../app/theme';

export function useLibraryApp(initial: SettingsSnapshot) {
  const [controller, state] = useControllerState(() => new LibraryController(desktopApi(), initial));
  const detail = useSyncExternalStore(controller.romDetail.subscribe, controller.romDetail.getSnapshot);
  const settings = useSyncExternalStore(controller.preferences.subscribe, controller.preferences.getSnapshot);

  useEffect(() => controller.subscribeProgress(), [controller]);
  useEffect(() => {
    const lifetime = new AbortController();
    void controller.load(lifetime.signal);
    return () => {
      lifetime.abort();
      controller.cancelLoad();
      controller.romDetail.close();
    };
  }, [controller]);
  useEffect(() => watchTheme(settings.appearance.theme), [settings.appearance.theme]);

  return { ...state, settings, ...detail, ...controller.actions() };
}
