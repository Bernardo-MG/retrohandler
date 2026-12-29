import type { QueryExecutor } from '../../components/sqlite';

/** Refresh the affected relation inside the transaction that changed its inputs. */
export function refreshDatMatches(
  executor: QueryExecutor,
  scope: 'matchFileScope' | 'matchDatScope' | 'matchRomScope' | 'matchSystemScope',
  id: number | string
): void {
  const sql = executor.queries.render('identification.refreshMatches', {
    scope: executor.queries.sql(`identification.${scope}`)
  });
  executor.execute({ sql }, id);
}
