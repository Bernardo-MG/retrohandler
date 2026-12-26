import { useEffect } from 'react';
import { desktopApi } from '../api/desktop-api';
import { useControllerState } from '../hooks/useControllerState';
import { RomProviderController, type RomProviderProps } from './RomProviderController';
export type { RomProviderProps } from './RomProviderController';

export function useRomProvider(props: RomProviderProps) {
  const [controller, state] = useControllerState(
    () => new RomProviderController(desktopApi(), props.detail?.title ?? '', props.preferences)
  );
  useEffect(() => {
    void controller.load();
    return () => controller.dispose();
  }, [controller]);
  return { ...state, ...controller.actions(props) };
}
