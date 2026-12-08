import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type IdentificationApi = Pick<
  DesktopApi,
  'importDat' | 'identifySource' | 'cancelIdentification' | 'onIdentificationProgress'
>;

export function createIdentificationApi(client: IpcClient): IdentificationApi {
  return {
    importDat: () => client.invoke('importDat'),
    identifySource: (source, jobId) => client.invoke('identifySource', source, jobId),
    cancelIdentification: (jobId) => client.invoke('cancelIdentification', jobId),
    onIdentificationProgress: (listener) => client.subscribe('onIdentificationProgress', listener)
  };
}
