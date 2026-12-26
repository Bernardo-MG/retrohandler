import type { SystemsApi } from '../../contracts/desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

export function createSystemsApi(client: IpcClient): SystemsApi {
  return {
    getSystemConfiguration: () => client.invoke('getSystemConfiguration'),
    saveSystemConfiguration: (catalogue) => client.invoke('saveSystemConfiguration', catalogue),
    resetSystemConfiguration: () => client.invoke('resetSystemConfiguration')
  };
}
