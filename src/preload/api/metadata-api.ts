import type { DesktopApi } from '../../contracts/desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createMetadataProviderApi(
  client: IpcClient
): Pick<
  DesktopApi,
  | 'listMetadataProviders'
  | 'searchMetadata'
  | 'listMetadataCatalogueProviders'
  | 'getMetadataCatalogueStatus'
  | 'clearMetadataCatalogue'
  | 'refreshMetadataCatalogue'
  | 'cancelMetadataCatalogueUpdate'
  | 'onMetadataCatalogueProgress'
> {
  return {
    listMetadataProviders: () => client.invoke('listMetadataProviders'),
    searchMetadata: (providerId, query, system) => client.invoke('searchMetadata', providerId, query, system),
    listMetadataCatalogueProviders: () => client.invoke('listMetadataCatalogueProviders'),
    getMetadataCatalogueStatus: (providerId) => client.invoke('getMetadataCatalogueStatus', providerId),
    clearMetadataCatalogue: (providerId) => client.invoke('clearMetadataCatalogue', providerId),
    refreshMetadataCatalogue: (providerId, jobId) =>
      client.invoke('refreshMetadataCatalogue', providerId, jobId),
    cancelMetadataCatalogueUpdate: (jobId) => client.invoke('cancelMetadataCatalogueUpdate', jobId),
    onMetadataCatalogueProgress: (listener) => client.subscribe('onMetadataCatalogueProgress', listener)
  };
}
