import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type ExportApi = Pick<
  DesktopApi,
  'listExporters' | 'chooseExportFolder' | 'prepareExport' | 'runExport' | 'discardExport'
>;

export function createExportApi(client: IpcClient): ExportApi {
  return {
    listExporters: () => client.invoke('listExporters'),
    chooseExportFolder: () => client.invoke('chooseExportFolder'),
    prepareExport: (exporterId, options) => client.invoke('prepareExport', exporterId, options),
    runExport: (preparationId, selections) => client.invoke('runExport', preparationId, selections),
    discardExport: (preparationId) => client.invoke('discardExport', preparationId)
  };
}
