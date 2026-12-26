import { isNumericId } from './numeric-identity';

export class Company {

  public readonly name: string;

  public get key(): string {
    return this.name.toLowerCase().normalize('NFKC');
  }

  constructor(
    public readonly id: number | null,
    value: string
  ) {
    if (id !== null && !isNumericId(id)) {
      throw new Error('Invalid company identity.');
    }
    if (typeof value !== 'string' || value.includes('\0')) {
      throw new Error('Invalid metadata text.');
    }
    const name = value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
    if (!name) {
      throw new Error('Company name must not be empty.');
    }
    this.name = name;
  }

  // Public methods

  public static selection(
    values: readonly (string | Company)[],
    role: 'developers' | 'publishers'
  ): Company[] {
    if (!Array.isArray(values)) {
      throw new Error(`Invalid ${role}.`);
    }
    const companies = new Map<string, Company>();
    for (const value of values) {
      const company = value instanceof Company ? new Company(value.id, value.name) : new Company(null, value);
      if (!companies.has(company.key)) {
        companies.set(company.key, company);
      }
    }
    return [...companies.values()];
  }

}
