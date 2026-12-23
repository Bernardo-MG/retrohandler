export class DatCatalogue {
  public readonly name: string;

  constructor(
    public readonly id: number | null,
    name: string
  ) {
    this.name = name.trim();
    if (!this.name || this.name.length > 250 || this.name.includes('\0')) {
      throw new Error('Invalid DAT catalogue name.');
    }
    Object.freeze(this);
  }
}
