import type { DesktopApi } from '../../desktop-api';
import type { IpcClient } from '../ipc/ipc-client';

type SystemsApi = Pick<
  DesktopApi,
  'getSystemConfiguration' | 'saveSystemConfiguration' | 'resetSystemConfiguration'
>;

export function createSystemsApi(client: IpcClient): SystemsApi {
  return {
    getSystemConfiguration: () => client.invoke('getSystemConfiguration'),
    saveSystemConfiguration: (catalogue) => client.invoke('saveSystemConfiguration', catalogue),
    resetSystemConfiguration: () => client.invoke('resetSystemConfiguration')
  };
}
