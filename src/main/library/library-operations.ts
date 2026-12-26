/** Serialize operations that mutate the library or depend on a stable inventory during writes. */
export class LibraryOperations {

  private active: string | null = null;

  // Public methods

  public assertIdle(): void {
    if (this.active !== null) {
      throw new Error(`A library operation is already running: ${this.active}.`);
    }
  }

  public async run<T>(name: string, operation: () => Promise<T>): Promise<T> {
    this.assertIdle();
    this.active = name;
    try {
      return await operation();
    } finally {
      this.active = null;
    }
  }

}
