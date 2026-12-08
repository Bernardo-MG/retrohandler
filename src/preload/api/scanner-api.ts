import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type ScannerApi = Pick<DesktopApi, 'chooseRomFolder' | 'scanIndexedFolder' | 'cancelScan' | 'onScanProgress'>;

export function createScannerApi(client: IpcClient): ScannerApi {
  return {
    chooseRomFolder: () => client.invoke('chooseRomFolder'),
    scanIndexedFolder: (folder, systemId, jobId) =>
      client.invoke('scanIndexedFolder', folder, systemId, jobId),
    cancelScan: (jobId) => client.invoke('cancelScan', jobId),
    onScanProgress: (listener) => client.subscribe('onScanProgress', listener)
  };
}
