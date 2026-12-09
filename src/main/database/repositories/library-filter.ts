import type { LibraryFilter } from '../../../contracts/library';
import type { QueryExecutor } from '../../components/sqlite';

/** All data values are bound parameters. SQL fragments come from the catalog only. */
export function buildFilter(
  executor: QueryExecutor,
  filter: LibraryFilter
): {
  where: string;
  params: unknown[];
} {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filter.systemId !== null) {
    clauses.push(executor.sql('library.filterSystem'));
    params.push(filter.systemId);
  }
  if (filter.search.trim()) {
    clauses.push(executor.sql('library.filterSearch'));
    const pattern = `%${filter.search.trim().replace(/[!%_]/g, (char) => `!${char}`)}%`;
    params.push(pattern, pattern, pattern);
  }
  if (filter.identification) {
    if (filter.identification === 'pending') {
      clauses.push(executor.sql('library.filterPending'));
    } else {
      clauses.push(executor.sql('library.filterStatus'));
      params.push(filter.identification);
    }
  }

  return { where: clauses.length ? `WHERE ${clauses.join('\n  AND ')}` : '', params };
}
