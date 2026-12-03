/** Prevent overlapping execution within one export scope, releasing the lock on every outcome. */
export class ExportExecutionGuard {
  private running = false;

  public async run<T>(execute: () => Promise<T>): Promise<T> {
    if (this.running) {
      throw new Error('Another configuration export is running.');
    }
    this.running = true;
    try {
      return await execute();
    } finally {
      this.running = false;
    }
  }
}
