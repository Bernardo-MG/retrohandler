import { useEffect, useState, type ChangeEvent } from 'react';
import type { SystemDefinition } from '../../../shared';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { parseList } from './system-management-model';
import { SystemManagementController } from './SystemManagementController';

export function useSystemManagement() {
  const [controller, state] = useControllerState(() => new SystemManagementController(desktopApi()));
  useEffect(() => {
    const request = new AbortController();
    void controller.load(request.signal);
    return () => request.abort();
  }, [controller]);
  return {
    ...state,
    system: state.draft?.systems.find((system) => system.id === state.selected),
    dirty: JSON.stringify(state.draft) !== JSON.stringify(state.saved),
    select: (event: ChangeEvent<HTMLSelectElement>) => controller.select(event.target.value),
    add: controller.add,
    changeSystem: controller.changeSystem,
    discard: controller.discard,
    requestReset: controller.requestReset,
    cancelReset: controller.cancelReset,
    save: () => void controller.save(),
    reset: () => void controller.reset()
  };
}

export function useSystemFields(system: SystemDefinition, update: (value: SystemDefinition) => void) {
  function mapping(plugin: string, key: string, value: string | readonly string[]) {
    const settings = { ...system.plugins[plugin] };
    if (value.length) {
      settings[key] = value;
    } else {
      delete settings[key];
    }
    update({ ...system, plugins: { ...system.plugins, [plugin]: settings } });
  }
  return {
    name: (event: ChangeEvent<HTMLInputElement>) => update({ ...system, name: event.target.value }),
    manufacturer: (event: ChangeEvent<HTMLInputElement>) =>
      update({ ...system, manufacturer: event.target.value || null }),
    extensions: (extensions: string[]) => update({ ...system, extensions }),
    retropie: (event: ChangeEvent<HTMLInputElement>) => mapping('retropie', 'folder', event.target.value),
    libretro: (event: ChangeEvent<HTMLInputElement>) => mapping('libretro', 'platform', event.target.value),
    launchbox: (values: string[]) => mapping('launchbox', 'platforms', values)
  };
}

/** Keep punctuation while typing; parse only for the catalogue value. */
export function useSystemListField(values: readonly string[], change: (values: string[]) => void) {
  const [text, setText] = useState(values.join(', '));
  useEffect(() => {
    setText((current) =>
      JSON.stringify(parseList(current)) === JSON.stringify(values) ? current : values.join(', ')
    );
  }, [values]);
  function onChange(event: ChangeEvent<HTMLInputElement>) {
    setText(event.target.value);
    change(parseList(event.target.value));
  }
  return { text, onChange };
}
