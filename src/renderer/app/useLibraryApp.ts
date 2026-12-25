import { useEffect } from 'react';
import type { SettingsSnapshot } from '../../contracts/settings';
import { desktopApi } from '../api/desktop-api';
import { useControllerState } from '../hooks/useControllerState';
import { LibraryController } from './library-controller';
import { watchTheme } from './theme';

export function useLibraryApp(initial: SettingsSnapshot) {
  const [controller, state] = useControllerState(() => new LibraryController(desktopApi(), initial));
  useEffect(() => controller.subscribeProgress(), [controller]);
  useEffect(() => {
    void controller.load();
  }, [controller]);
  useEffect(() => watchTheme(state.settings.appearance.theme), [state.settings.appearance.theme]);
  return { ...state, ...state.detailState, ...controller.actions() };
}
