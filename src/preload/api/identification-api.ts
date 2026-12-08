import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type IdentificationApi = Pick<
  DesktopApi,
  'importDat' | 'identifySystem' | 'cancelIdentification' | 'onIdentificationProgress'
>;

export function createIdentificationApi(client: IpcClient): IdentificationApi {
  return {
    importDat: () => client.invoke('importDat'),
    identifySystem: (systemId, jobId) => client.invoke('identifySystem', systemId, jobId),
    cancelIdentification: (jobId) => client.invoke('cancelIdentification', jobId),
    onIdentificationProgress: (listener) => client.subscribe('onIdentificationProgress', listener)
  };
}
