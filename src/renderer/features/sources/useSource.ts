import type { FormEvent } from 'react';
import type { RomSourceInfo, SystemDefinition } from '../../../shared';
import { useControllerState } from '../../hooks/useControllerState';
import { SourceController, type SourceActions } from './SourceController';

export interface SourcePanelProps extends SourceActions {
  romSources: RomSourceInfo[];
  systems: readonly SystemDefinition[];
  selected: string | null;
  busy: boolean;
  select(source: string | null): void;
}

export function useSource({
  romSources,
  systems,
  selected,
  busy,
  select,
  rename,
  remove
}: SourcePanelProps) {
  const [controller, state] = useControllerState(
    () => new SourceController((message) => window.confirm(message))
  );
  function submitName(event: FormEvent<HTMLFormElement>, romSource: RomSourceInfo) {
    event.preventDefault();
    void controller.saveName(romSource, busy, rename);
  }
  return {
    ...state,
    romSources,
    systems,
    selected,
    busy,
    select,
    totalGames: romSources.reduce((sum, romSource) => sum + romSource.gameCount, 0),
    setLabel: controller.setLabel,
    beginRename: controller.beginRename,
    cancelRename: controller.cancelRename,
    submitName,
    forget: (romSource: RomSourceInfo) => controller.forget(romSource, remove)
  };
}

export type SourceViewModel = ReturnType<typeof useSource>;
