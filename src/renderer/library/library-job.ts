export class LibraryJob {

  private current: { id: string; cancel: () => Promise<boolean>; requested: boolean } | null = null;

  // Event handlers

  public async cancel(): Promise<boolean> {
    const job = this.current;
    if (!job || job.requested) {
      return false;
    }
    job.requested = true;
    try {
      const accepted = await job.cancel();
      if (!accepted) {
        job.requested = false;
      }
      return accepted;
    } catch (error) {
      job.requested = false;
      throw error;
    }
  }

  // Public methods

  public async execute<T>(id: string, cancel: () => Promise<boolean>, action: () => Promise<T>): Promise<T> {
    if (this.current) {
      throw new Error('A library job is already running.');
    }
    this.current = { id, cancel, requested: false };
    try {
      return await action();
    } finally {
      this.current = null;
    }
  }

  public matches(id: string): boolean {
    return this.current?.id === id;
  }

}
