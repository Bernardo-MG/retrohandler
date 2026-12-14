import type { ExporterApi } from '../../contracts/plugins/export';
import type { IpcClient } from '../ipc/ipc-client';

export function createExportApi(client: IpcClient): ExporterApi {
  return {
    listExporters: () => client.invoke('listExporters'),
    chooseExportFolder: () => client.invoke('chooseExportFolder'),
    prepareExport: (exporterId, options) => client.invoke('prepareExport', exporterId, options),
    runExport: (preparationId, selections) => client.invoke('runExport', preparationId, selections),
    discardExport: (preparationId) => client.invoke('discardExport', preparationId)
  };
}
