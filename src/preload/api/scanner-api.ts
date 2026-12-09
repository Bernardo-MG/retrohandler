import type { ScannerApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createScannerApi(client: IpcClient): ScannerApi {
  return {
    chooseRomFolder: () => client.invoke('chooseRomFolder'),
    scanIndexedFolder: (folder, systemId, jobId) =>
      client.invoke('scanIndexedFolder', folder, systemId, jobId),
    cancelScan: (jobId) => client.invoke('cancelScan', jobId),
    onScanProgress: (listener) => client.subscribe('onScanProgress', listener)
  };
}
