import { useAssignedCataloguesView } from './useAssignedCataloguesView';

export function AssignedCatalogues({
  catalogues,
  busy,
  onBrowse
}: {
  catalogues: readonly { id: number; name: string; games: number }[];
  busy: boolean;
  onBrowse: (id: number) => void;
}) {
  const { setExpanded, coverage, error } = useAssignedCataloguesView(catalogues, busy);
  return (
    <details className="assigned-catalogues" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>
        {catalogues.length} assigned DAT {catalogues.length === 1 ? 'catalogue' : 'catalogues'}
      </summary>
      {error && <p role="alert">{error}</p>}
      {catalogues.map((dat) => (
        <div key={dat.id}>
          <strong>{dat.name}</strong> · {dat.games} reference games
          <button disabled={busy} onClick={() => onBrowse(dat.id)}>
            Browse catalogue
          </button>
          {coverage[dat.id] && (
            <p>
              {coverage[dat.id].complete} complete · {coverage[dat.id].partial} partial ·{' '}
              {coverage[dat.id].missing} missing · {coverage[dat.id].unknown} unknown
            </p>
          )}
        </div>
      ))}
    </details>
  );
}
