import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';

import { pageSize } from './DatBrowserController';

import { useDatBrowserView } from './useDatBrowserView';

export function DatBrowser({
  catalogue,
  onBack,
  busy
}: {
  readonly catalogue: DatCatalogueSummary;
  onBack(): void;
  busy: boolean;
}) {
  const {
    search,
    offset,
    page,
    selected,
    detail,
    error,
    detailError,
    setSelected,
    changeSearch,
    previousPage,
    nextPage
  } = useDatBrowserView(catalogue);
  return (
    <section className="dat-workspace">
      <button className="secondary" disabled={busy} onClick={onBack}>
        Back
      </button>
      <h2>{catalogue.name}</h2>
      <p>{catalogue.games.toLocaleString()} reference games</p>
      <div className="dat-filters">
        <label>
          Search <input value={search} onChange={changeSearch} />
        </label>
      </div>
      <div className={selected !== null ? 'dat-split' : undefined}>
        <div className="dat-results">
          {error ? (
            <p role="alert">{error}</p>
          ) : !page ? (
            <p role="status">Loading games…</p>
          ) : (
            <>
              <table>
                <thead>
                  <tr>
                    <th>Reference game</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((game) => (
                    <tr key={game.id} className={selected === game.id ? 'release-selected' : undefined}>
                      <td>
                        <button onClick={() => setSelected(game.id)}>{game.name}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!page.items.length && <p>No matching reference games.</p>}
              <div className="library-pagination">
                <button disabled={offset === 0} onClick={previousPage}>
                  Previous
                </button>
                <span>{page.total} games</span>
                <button disabled={offset + pageSize >= page.total} onClick={nextPage}>
                  Next
                </button>
              </div>
            </>
          )}
        </div>
        {selected !== null && (
          <aside className="dat-inspector">
            <button onClick={() => setSelected(null)}>Close details</button>
            {detailError ? (
              <p role="alert">{detailError}</p>
            ) : !detail ? (
              <p role="status">Loading details…</p>
            ) : (
              <>
                <h3>{detail.name}</h3>
                <h4>Expected files</h4>
                {detail.entries.map((entry) => (
                  <div key={entry.id}>
                    <strong>{entry.filename}</strong>
                    <ul>
                      {entry.fingerprints.map((fingerprint) => (
                        <li key={fingerprint.algorithm}>
                          {fingerprint.algorithm}: <code>{fingerprint.hash}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
