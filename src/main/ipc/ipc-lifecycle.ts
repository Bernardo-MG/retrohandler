type Invocation<Event> = (event: Event, ...args: unknown[]) => unknown;

/** Owns admitted IPC invocations until their asynchronous work has settled. */
export class IpcLifecycle<Event> {
  private readonly controller = new AbortController();
  private readonly active = new Set<Promise<unknown>>();

  constructor(private readonly ipc: { handle(channel: string, listener: Invocation<Event>): void }) {}

  public get signal(): AbortSignal {
    return this.controller.signal;
  }

  public handle(channel: string, listener: Invocation<Event>): void {
    this.ipc.handle(channel, async (event, ...args) => {
      if (this.signal.aborted) {
        throw new Error('Application is shutting down.');
      }
      const task = Promise.resolve().then(() => listener(event, ...args));
      this.active.add(task);
      try {
        return await task;
      } finally {
        this.active.delete(task);
      }
    });
  }

  public async stop(): Promise<void> {
    this.controller.abort();
    await Promise.allSettled(this.active);
  }
}
