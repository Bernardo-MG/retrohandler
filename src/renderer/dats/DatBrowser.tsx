import { DAT_COVERAGE_STATUSES } from '../../contracts/dat-browse';
import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';

import { pageSize } from './DatBrowserController';

import { useDatBrowserView } from './useDatBrowserView';

export function DatBrowser({
  catalogue,
  onBack,
  onOpenRom,
  busy,
  onMatch
}: {
  readonly catalogue: DatCatalogueSummary;
  onBack(): void;
  onOpenRom(id: string): void;
  busy: boolean;
  onMatch(): Promise<boolean | undefined>;
}) {
  const {
    coverage,
    filter,
    search,
    offset,
    page,
    selected,
    detail,
    error,
    detailError,
    coverageError,
    setSelected,
    changeSearch,
    changeFilter,
    previousPage,
    nextPage,
    match
  } = useDatBrowserView(catalogue, onMatch);
  return (
    <section className="dat-workspace">
      <button className="secondary" disabled={busy} onClick={onBack}>
        Back
      </button>
      <h2>{catalogue.name}</h2>
      <button disabled={busy} onClick={match}>
        Match releases
      </button>
      <p>{catalogue.games} reference games · Recorded coverage (not a filesystem scan)</p>
      {coverageError && <p role="alert">{coverageError}</p>}
      {coverage && (
        <p>{DAT_COVERAGE_STATUSES.map((status) => `${coverage[status]} ${status}`).join(' · ')}</p>
      )}
      <div className="dat-filters">
        <label>
          Search <input value={search} onChange={changeSearch} />
        </label>
        <label>
          Coverage{' '}
          <select value={filter ?? ''} onChange={changeFilter}>
            <option value="">All games</option>
            {DAT_COVERAGE_STATUSES.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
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
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((game) => (
                    <tr key={game.id} className={selected === game.id ? 'release-selected' : undefined}>
                      <td>
                        <button onClick={() => setSelected(game.id)}>{game.name}</button>
                      </td>
                      <td>
                        <span className="release-status" data-status={game.recordedCoverage}>
                          {game.recordedCoverage}
                        </span>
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
                <h3>{detail.definition.name}</h3>
                <p>Recorded coverage: {detail.recordedCoverage}</p>
                <h4>Expected files</h4>
                {detail.definition.entries.map((entry) => (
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
                <h4>Recorded matching releases</h4>
                {!detail.matchingRoms.length && <p>No recorded matches.</p>}
                {detail.matchingRoms.map((rom) => (
                  <p key={rom.id}>
                    <button onClick={() => onOpenRom(rom.id)}>{rom.title}</button>
                  </p>
                ))}
              </>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
