import type { DesktopApi } from '../../contracts/desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createMetadataProviderApi(
  client: IpcClient
): Pick<
  DesktopApi,
  | 'listMetadataProviders'
  | 'searchMetadata'
  | 'cancelMetadataSearch'
  | 'onMetadataSearchProgress'
  | 'clearMetadataCatalogue'
> {
  return {
    listMetadataProviders: () => client.invoke('listMetadataProviders'),
    searchMetadata: (providerId, query, system, jobId) =>
      client.invoke('searchMetadata', providerId, query, system, jobId),
    cancelMetadataSearch: (jobId) => client.invoke('cancelMetadataSearch', jobId),
    onMetadataSearchProgress: (listener) => client.subscribe('onMetadataSearchProgress', listener),
    clearMetadataCatalogue: (providerId) => client.invoke('clearMetadataCatalogue', providerId)
  };
}
