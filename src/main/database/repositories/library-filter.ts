import type { LibraryFilter } from '../../../contracts/library';
import type { SqlQueryRegistry } from '../../components/sqlite';

/** All data values are bound parameters. SQL fragments come from the catalog only. */
export function buildFilter(
  queries: Pick<SqlQueryRegistry, 'sql'>,
  filter: LibraryFilter
): {
  where: string;
  params: unknown[];
} {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filter.systemId !== null) {
    clauses.push(queries.sql('library.filterSystem'));
    params.push(filter.systemId);
  }
  if (filter.search.trim()) {
    clauses.push(queries.sql('library.filterSearch'));
    const pattern = `%${filter.search.trim().replace(/[!%_]/g, (char) => `!${char}`)}%`;
    params.push(pattern, pattern, pattern);
  }
  if (filter.identification) {
    if (filter.identification === 'pending') {
      clauses.push(queries.sql('library.filterPending'));
    } else {
      clauses.push(queries.sql('library.filterStatus'));
      params.push(filter.identification);
    }
  }

  return { where: clauses.length ? `WHERE ${clauses.join('\n  AND ')}` : '', params };
}
