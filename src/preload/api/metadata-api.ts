import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type MetadataApi = Pick<
  DesktopApi,
  'searchMetadata' | 'applyMetadataCandidate' | 'findArtwork' | 'searchCovers' | 'metadataSave'
>;

export function createMetadataApi(client: IpcClient): MetadataApi {
  return {
    searchMetadata: (providerId, query, system) => client.invoke('searchMetadata', providerId, query, system),
    applyMetadataCandidate: (providerId, target, id) =>
      client.invoke('applyMetadataCandidate', providerId, target, id),
    findArtwork: (providerId, system, names) => client.invoke('findArtwork', providerId, system, names),
    searchCovers: (providerId, system, query, regionHint, refresh = false) =>
      client.invoke('searchCovers', providerId, system, query, regionHint, refresh),
    metadataSave: (target, data) => client.invoke('metadataSave', target, data)
  };
}
