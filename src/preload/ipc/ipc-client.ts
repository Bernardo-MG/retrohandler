import { channels, type ProgressMethod, type RequestMethod } from '../../ipc-channels';
import type { CollectionDesktopApi } from '../../desktop-api';

type ProgressHandler = (event: unknown, update: unknown) => void;

type ProgressPayloads = {
  [K in ProgressMethod]: Parameters<Parameters<CollectionDesktopApi[K]>[0]>[0];
};

/** Only the three transport operations needed by the bridge. */
export interface IpcTransport {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  on(channel: string, handler: ProgressHandler): unknown;
  removeListener(channel: string, handler: ProgressHandler): unknown;
}

export class IpcClient {
  constructor(private readonly transport: IpcTransport) {}

  public invoke<K extends RequestMethod>(
    method: K,
    ...args: Parameters<CollectionDesktopApi[K]>
  ): ReturnType<CollectionDesktopApi[K]> {
    // The main process validates requests and owns the corresponding response contract.
    return this.transport.invoke(channels[method], ...args) as ReturnType<CollectionDesktopApi[K]>;
  }

  public subscribe<K extends ProgressMethod>(
    method: K,
    listener: (update: ProgressPayloads[K]) => void
  ): () => void {
    const channel = channels[method];
    // Never expose the Electron event or its sender to the isolated renderer.
    const handler: ProgressHandler = (_event, update) => listener(update as ProgressPayloads[K]);
    this.transport.on(channel, handler);
    return () => {
      this.transport.removeListener(channel, handler);
    };
  }
}
