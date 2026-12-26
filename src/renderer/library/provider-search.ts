export class ProviderSearch {

  private revision = 0;

  // Public methods

  public begin(): number {
    return ++this.revision;
  }

  public invalidate(): void {
    this.revision++;
  }

  public matches(revision: number): boolean {
    return revision === this.revision;
  }

}
