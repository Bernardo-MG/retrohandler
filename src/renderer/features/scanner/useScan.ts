import { useEffect } from 'react';
import { useSystemCatalogue } from '../../utils/useSystemCatalogue';
import type { ScanReceipt } from '../../../shared';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { ScanController } from './ScanController';

export function useScan(
  systemId: string | null,
  onCompleted: (receipt: ScanReceipt) => Promise<void>,
  reportError: (message: string) => void,
  settingsOpen: boolean
) {
  const catalogue = useSystemCatalogue(settingsOpen);
  const systems = catalogue?.systems ?? [];
  const canScan = systems.some((system) => system.id === systemId);
  const [controller, state] = useControllerState(() => new ScanController(desktopApi()));
  useEffect(() => controller.connect(), [controller]);
  return {
    ...state,
    systems,
    canScan,
    scan: async () => {
      if (systemId && canScan) {
        await controller.scan(systemId, onCompleted, reportError);
      }
    },
    cancel: () => controller.cancel(reportError)
  };
}
