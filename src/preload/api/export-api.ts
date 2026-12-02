import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type ExportApi = Pick<DesktopApi, 'chooseExportFolder' | 'previewExport' | 'runExport'>;

export function createExportApi(client: IpcClient): ExportApi {
  return {
    chooseExportFolder: () => client.invoke('chooseExportFolder'),
    previewExport: (exporterId, options) => client.invoke('previewExport', exporterId, options),
    runExport: (exporterId, options, fingerprint) =>
      client.invoke('runExport', exporterId, options, fingerprint)
  };
}
