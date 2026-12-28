import { useEffect, useState } from 'react';
import type { DatCoverage, DatGameDetails, DatGameRecord } from '../../contracts/dat-browse';
import { COMPLETENESS_STATUSES, type CompletenessStatus } from '../../contracts/identification';
import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
import { desktopApi } from '../api/desktop-api';

const pageSize = 50;

export function DatBrowser({
  catalogue,
  onBack,
  onOpenRom
}: {
  readonly catalogue: DatCatalogueSummary;
  onBack(): void;
  onOpenRom(id: string): void;
}) {
  const [coverage, setCoverage] = useState<DatCoverage | null>(null);
  const [filter, setFilter] = useState<CompletenessStatus | undefined>();
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ items: DatGameRecord[]; total: number } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<DatGameDetails | null>(null);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [coverageError, setCoverageError] = useState('');

  useEffect(() => {
    let active = true;
    void desktopApi()
      .getDatCoverage(catalogue.id)
      .then((value) => {
        if (active) {
          setCoverage(value);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setCoverageError(String(reason));
        }
      });
    return () => {
      active = false;
    };
  }, [catalogue.id]);

  useEffect(() => {
    let active = true;
    setPage(null);
    setError('');
    void desktopApi()
      .queryDatGames({ datId: catalogue.id, search, coverage: filter, offset, limit: pageSize })
      .then((value) => {
        if (active) {
          setPage(value);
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
  }, [catalogue.id, search, filter, offset]);

  useEffect(() => {
    let active = true;
    setDetail(null);
    setDetailError('');
    if (selected !== null) {
      void desktopApi()
        .getDatGame(selected)
        .then((value) => {
          if (active) {
            setDetail(value);
            if (!value) {
              setDetailError('Reference game no longer exists.');
            }
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setDetailError(String(reason));
          }
        });
    }
    return () => {
      active = false;
    };
  }, [selected]);

  return (
    <section className="dat-workspace">
      <button onClick={onBack}>Back</button>
      <h2>{catalogue.name}</h2>
      <p>{catalogue.games} reference games · Recorded coverage (not a filesystem scan)</p>
      {coverageError && <p role="alert">{coverageError}</p>}
      {coverage && (
        <p>{COMPLETENESS_STATUSES.map((status) => `${coverage[status]} ${status}`).join(' · ')}</p>
      )}
      <div className="dat-filters">
        <label>
          Search{' '}
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setOffset(0);
              setSelected(null);
            }}
          />
        </label>
        <label>
          Coverage{' '}
          <select
            value={filter ?? ''}
            onChange={(event) => {
              setFilter(COMPLETENESS_STATUSES.find((status) => status === event.target.value));
              setOffset(0);
              setSelected(null);
            }}
          >
            <option value="">All games</option>
            {COMPLETENESS_STATUSES.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </label>
      </div>
      <div className={selected !== null ? 'dat-split' : undefined}>
        <div>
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
                    <th>Recorded coverage</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((game) => (
                    <tr key={game.id} className={selected === game.id ? 'release-selected' : undefined}>
                      <td>
                        <button onClick={() => setSelected(game.id)}>{game.name}</button>
                      </td>
                      <td>{game.recordedCoverage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!page.items.length && <p>No matching reference games.</p>}
              <div className="library-pagination">
                <button
                  disabled={offset === 0}
                  onClick={() => {
                    setOffset(Math.max(0, offset - pageSize));
                    setSelected(null);
                  }}
                >
                  Previous
                </button>
                <span>{page.total} games</span>
                <button
                  disabled={offset + pageSize >= page.total}
                  onClick={() => {
                    setOffset(offset + pageSize);
                    setSelected(null);
                  }}
                >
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
