/** Reject overlapping work and release ownership on success, failure or cancellation. */
export class ExclusiveOperation {
  private running = false;

  constructor(private readonly busyMessage: string) {}

  public async run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.running) {
      throw new Error(this.busyMessage);
    }
    this.running = true;
    try {
      return await operation();
    } finally {
      this.running = false;
    }
  }
}
