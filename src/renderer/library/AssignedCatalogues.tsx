import { useAssignedCataloguesView } from './useAssignedCataloguesView';

export function AssignedCatalogues({
  catalogues,
  busy,
  coverageRevision,
  onBrowse,
  onMatch
}: {
  catalogues: readonly { id: number; name: string; games: number }[];
  busy: boolean;
  coverageRevision: number;
  onBrowse: (id: number) => void;
  onMatch: (id: number) => void;
}) {
  const { setExpanded, coverage, error } = useAssignedCataloguesView(catalogues, coverageRevision);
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
          <button disabled={busy} onClick={() => onMatch(dat.id)}>
            Match releases
          </button>
          {coverage[dat.id] && (
            <p>
              {coverage[dat.id].verified} verified · {coverage[dat.id].unmatched} unmatched
            </p>
          )}
        </div>
      ))}
    </details>
  );
}
