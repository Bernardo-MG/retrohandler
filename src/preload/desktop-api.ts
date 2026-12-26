import type { DesktopApi } from '../contracts/desktop-api';
import { IpcClient, type IpcTransport } from './ipc/ipc-client';
import { createSettingsApi } from './api/settings-api';
import { createMetadataProviderApi } from './api/metadata-api';
import { createExportApi } from './api/export-api';
import { createSystemsApi } from './api/systems-api';
import { createPluginsApi } from './api/plugins-api';
import { createLibraryApi } from './api/library-api';

/** Compose the isolated desktop bridge from capability APIs. */
export function createDesktopApi(transport: IpcTransport): DesktopApi {
  const client = new IpcClient(transport);
  return {
    ...createSettingsApi(client),
    ...createSystemsApi(client),
    ...createPluginsApi(client),
    ...createMetadataProviderApi(client),
    ...createLibraryApi(client),
    ...createExportApi(client)
  };
}
