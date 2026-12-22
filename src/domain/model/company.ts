export class Company {
  public readonly name: string;

  constructor(
    public readonly id: number | null,
    value: string
  ) {
    if (typeof value !== 'string' || value.includes('\0')) {
      throw new Error('Invalid metadata text.');
    }
    const name = value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
    if (!name) {
      throw new Error('Company name must not be empty.');
    }
    this.name = name;
  }

  public get key(): string {
    return this.name.toLowerCase().normalize('NFKC');
  }
}
