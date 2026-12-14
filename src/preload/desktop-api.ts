import type { DesktopApi } from '../desktop-api';
import { IpcClient, type IpcTransport } from './ipc/ipc-client';
import { createSettingsApi } from './api/settings-api';
import { createLibraryApi } from './api/library-api';
import { createScannerApi } from './api/scanner-api';
import { createMetadataApi } from './api/metadata-api';
import { createIdentificationApi } from './api/identification-api';
import { createExportApi } from './api/export-api';
import { createSystemsApi } from './api/systems-api';
import { createPluginsApi } from './api/plugins-api';

export function createDesktopApi(transport: IpcTransport): DesktopApi {
  const client = new IpcClient(transport);
  return {
    ...createSettingsApi(client),
    ...createSystemsApi(client),
    ...createPluginsApi(client),
    ...createLibraryApi(client),
    ...createScannerApi(client),
    ...createMetadataApi(client),
    ...createIdentificationApi(client),
    ...createExportApi(client)
  };
}
