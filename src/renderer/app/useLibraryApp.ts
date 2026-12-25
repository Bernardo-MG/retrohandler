import { useEffect, useSyncExternalStore } from 'react';
import type { SettingsSnapshot } from '../../contracts/settings';
import { desktopApi } from '../api/desktop-api';
import { useControllerState } from '../hooks/useControllerState';
import { LibraryController } from './library-controller';
import { watchTheme } from './theme';

export function useLibraryApp(initial: SettingsSnapshot) {
  const [controller, state] = useControllerState(() => new LibraryController(desktopApi(), initial));
  const detail = useSyncExternalStore(controller.romDetail.subscribe, controller.romDetail.getSnapshot);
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
  useEffect(() => watchTheme(state.settings.appearance.theme), [state.settings.appearance.theme]);
  return { ...state, ...detail, ...controller.actions() };
}
