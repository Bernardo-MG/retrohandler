import type { CollectionDesktopApi, DesktopApi } from '../desktop-api';
import { IpcClient, type IpcTransport } from './ipc/ipc-client';
import { createSettingsApi } from './api/settings-api';
import { createLibraryApi } from './api/library-api';
import { createScannerApi } from './api/scanner-api';
import { createMetadataApi, createMetadataProviderApi } from './api/metadata-api';
import { createIdentificationApi } from './api/identification-api';
import { createExportApi } from './api/export-api';
import { createSystemsApi } from './api/systems-api';
import { createPluginsApi } from './api/plugins-api';
import { createCollectionApi } from './api/collection-api';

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

/** The isolated collection bridge is installed together with the collection desktop. */
export function createCollectionDesktopApi(transport: IpcTransport): CollectionDesktopApi {
  const client = new IpcClient(transport);
  return {
    ...createSettingsApi(client),
    ...createSystemsApi(client),
    ...createPluginsApi(client),
    ...createMetadataProviderApi(client),
    ...createCollectionApi(client),
    ...createExportApi(client)
  };
}
