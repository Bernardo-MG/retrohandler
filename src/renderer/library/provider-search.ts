export class ProviderSearch {
  private revision = 0;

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
