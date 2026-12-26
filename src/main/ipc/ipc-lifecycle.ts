type Invocation<Event> = (event: Event, ...args: unknown[]) => unknown;

/** Owns admitted IPC invocations until their asynchronous work has settled. */
export class IpcLifecycle<Event> {

  private readonly controller = new AbortController();
  private readonly active = new Set<Promise<unknown>>();
  private readonly channels = new Set<string>();

  public get signal(): AbortSignal {
    return this.controller.signal;
  }

  constructor(
    private readonly ipc: {
      handle(channel: string, listener: Invocation<Event>): void;
      removeHandler(channel: string): void;
    },
    private readonly authorize: (event: Event) => boolean
  ) {}

  // Lifecycle hooks

  public async stop(): Promise<void> {
    this.controller.abort();
    await Promise.allSettled(this.active);
    for (const channel of this.channels) {
      this.ipc.removeHandler(channel);
    }
    this.channels.clear();
  }

  // Public methods

  public handle(channel: string, listener: Invocation<Event>): void {
    this.signal.throwIfAborted();
    this.ipc.handle(channel, async (event, ...args) => {
      if (this.signal.aborted) {
        throw new Error('Application is shutting down.');
      }
      if (!this.authorize(event)) {
        throw new Error('Unauthorized IPC sender.');
      }
      const task = Promise.resolve().then(() => listener(event, ...args));
      this.active.add(task);
      try {
        return await task;
      } finally {
        this.active.delete(task);
      }
    });
    this.channels.add(channel);
  }

}
