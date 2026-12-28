import { useEffect, useState } from 'react';
import type { DatCoverage } from '../../contracts/dat-browse';
import { desktopApi } from '../api/desktop-api';

export function AssignedCatalogues({
  catalogues,
  busy,
  onBrowse
}: {
  catalogues: readonly { id: number; name: string; games: number }[];
  busy: boolean;
  onBrowse: (id: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [coverage, setCoverage] = useState<Record<number, DatCoverage>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!expanded || busy) {
      return;
    }
    let active = true;
    setCoverage({});
    setError('');
    void Promise.all(catalogues.map(async ({ id }) => [id, await desktopApi().getDatCoverage(id)] as const))
      .then((entries) => {
        if (active) {
          setCoverage(Object.fromEntries(entries));
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(String(reason));
        }
      });
    return () => {
      active = false;
    };
  }, [catalogues, expanded, busy]);

  return (
    <details className="assigned-catalogues" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>Assigned DAT catalogues ({catalogues.length})</summary>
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
