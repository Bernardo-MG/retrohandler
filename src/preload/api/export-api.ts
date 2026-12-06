import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type ExportApi = Pick<DesktopApi, 'listExporters' | 'chooseExportFolder' | 'runExport'>;

export function createExportApi(client: IpcClient): ExportApi {
  return {
    listExporters: () => client.invoke('listExporters'),
    chooseExportFolder: () => client.invoke('chooseExportFolder'),
    runExport: (exporterId, options) => client.invoke('runExport', exporterId, options)
  };
}
