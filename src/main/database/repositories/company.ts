import { Company } from '../../../domain/model/company';
import type { CompanyRepository } from '../../../domain/repositories/company';
import type { QueryExecutor } from '../../components/sqlite';

/** Resolve names within the caller's metadata transaction. */
export class SqliteCompanyRepository implements CompanyRepository {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public removeUnused(): void {
    this.executor.execute('company.deleteUnusedCompanies');
  }

  public resolve(companies: readonly Company[]): Company[] {
    const known = new Map(
      this.executor.findAll<{ id: number; name: string }>('company.listCompanies').map(({ id, name }) => {
        const company = new Company(id, name);
        return [company.key, company] as const;
      })
    );
    return companies.map((company) => {
      const existing = known.get(company.key);
      if (existing) {
        return existing;
      }
      const { id } = this.executor.findRequired<{ id: number }>('company.insertCompany', company.name);
      const persisted = new Company(id, company.name);
      known.set(persisted.key, persisted);
      return persisted;
    });
  }

}
