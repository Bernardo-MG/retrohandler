import type { DesktopApi } from '../../shared';
import type { IpcClient } from '../ipc/ipc-client';

type ExportApi = Pick<
  DesktopApi,
  'getRetroPieMappings' | 'chooseExportFolder' | 'previewExport' | 'runExport'
>;

export function createExportApi(client: IpcClient): ExportApi {
  return {
    getRetroPieMappings: () => client.invoke('getRetroPieMappings'),
    chooseExportFolder: () => client.invoke('chooseExportFolder'),
    previewExport: (exporterId, options) => client.invoke('previewExport', exporterId, options),
    runExport: (exporterId, options, fingerprint) =>
      client.invoke('runExport', exporterId, options, fingerprint)
  };
}
