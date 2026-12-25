import { useEffect, type ChangeEvent } from 'react';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { PluginManagementController } from './PluginManagementController';

export function usePluginManagement() {
  const [controller, state] = useControllerState(() => new PluginManagementController(desktopApi()));
  useEffect(() => {
    const request = new AbortController();
    void controller.load(request.signal);
    return () => request.abort();
  }, [controller]);
  return {
    ...state,
    plugin: state.plugins.find((plugin) => plugin.id === state.selected),
    dirty: controller.isDirty(),
    canSelect: controller.canSelect(),
    editable: controller.editable(),
    select: (event: ChangeEvent<HTMLSelectElement>) => void controller.select(event.target.value),
    reload: () => void controller.load(),
    add: controller.add,
    changeRow: controller.changeRow,
    remove: controller.remove,
    discard: controller.discard,
    requestReset: controller.requestReset,
    cancelReset: controller.cancelReset,
    save: () => void controller.save(),
    reset: () => void controller.reset()
  };
}
