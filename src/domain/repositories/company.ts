import type { Company } from '../model/company';

export interface CompanyRepository {
  resolve(companies: readonly Company[]): Company[];
  removeUnused(): void;
}
