import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type LibraryApi = Pick<
  DesktopApi,
  | 'listRomSources'
  | 'queryLibrary'
  | 'listSystems'
  | 'removeRomSource'
  | 'bulkAssignSystem'
>;

export function createLibraryApi(client: IpcClient): LibraryApi {
  return {
    listRomSources: () => client.invoke('listRomSources'),
    queryLibrary: (query) => client.invoke('queryLibrary', query),
    listSystems: () => client.invoke('listSystems'),
    removeRomSource: (source) => client.invoke('removeRomSource', source),
    bulkAssignSystem: (selection, systemOverride) =>
      client.invoke('bulkAssignSystem', selection, systemOverride)
  };
}
