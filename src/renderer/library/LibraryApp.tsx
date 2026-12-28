import { useEffect, useMemo, useRef, useState } from 'react';
import type { SettingsSnapshot } from '../../contracts/settings/settings';
import { RomDetailView } from './RomDetailView';
import { IDENTIFICATION_STATUSES, COMPLETENESS_STATUSES } from '../../contracts/identification';
import { ExportPanel } from '../export/ExportPanel';
import { SettingsPanel } from '../settings/SettingsPanel';
import { RomProviderPanel } from './RomProviderPanel';
import { ScanDialog } from './ScanDialog';
import { AppShell } from '../app/AppShell';
import { AssignedCatalogues } from './AssignedCatalogues';
import { useLibraryApp } from './useLibraryApp';

export function LibraryApp({ initial }: { initial: SettingsSnapshot }) {
  const [bulk, setBulk] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [datSystemId, setDatSystemId] = useState('');
  const [workspace, setWorkspace] = useState<'library' | 'dats'>('library');
  const m = useLibraryApp(initial);

  const { query, detail, busy } = m;
  const assignedCatalogues = useMemo(() => m.dats.filter((dat) => dat.systemId === m.appliedQuery.systemId), [m.dats, m.appliedQuery.systemId]);
  const modalOpener = useRef<HTMLButtonElement | null>(null);
  const releaseOpener = useRef<HTMLButtonElement | null>(null);
  const releaseId = detail?.romId;
  const systemName = m.systems.find((system) => system.id === m.appliedQuery.systemId)?.name;
  const releaseCount = m.systemCounts
    .filter((system) => !m.appliedQuery.systemId || system.systemId === m.appliedQuery.systemId)
    .reduce((count, system) => count + system.romCount, 0);

  useEffect(() => {
    if (m.panel === null && modalOpener.current) {
      modalOpener.current.focus();
      modalOpener.current = null;
    }
  }, [m.panel]);

  useEffect(() => {
    if (!busy && !releaseId && releaseOpener.current) {
      releaseOpener.current.focus();
      releaseOpener.current = null;
    }
  }, [busy, releaseId]);

  return (
    <AppShell
      workspace={m.panel === 'settings' ? 'configuration' : workspace}
      navigationDisabled={busy || m.panel !== null || scanOpen}
      heading={workspace === 'library' && m.panel !== 'settings' ? systemName ?? 'Library' : undefined}
      subtitle={workspace === 'library' && m.panel !== 'settings' ? `${releaseCount} releases` : undefined}
      actions={workspace === 'library' && m.panel !== 'settings' && (
        <button
          className="primary"
          disabled={busy || m.panel !== null || !m.systems.length}
          onClick={() => setScanOpen(true)}
        >
          Scan games
        </button>
      )}
      sidebar={workspace === 'library' && m.panel !== 'settings' && (
        <nav className="library-systems" aria-label="Library systems">
          <h2>Systems</h2>
          <button
            aria-current={m.appliedQuery.systemId === null ? 'page' : undefined}
            disabled={busy || m.panel !== null}
            onClick={() => {
              void m.selectSystem(null);
            }}
          >
            All systems
          </button>
          {m.systems.map((system) => {
            const count = m.systemCounts.find((row) => row.systemId === system.id)?.romCount ?? 0;
            return count > 0 ? (
              <button
                key={system.id}
                aria-current={m.appliedQuery.systemId === system.id ? 'page' : undefined}
                disabled={busy || m.panel !== null}
                onClick={() => {
                  void m.selectSystem(system.id);
                }}
              >
                <span>{system.name}</span>
                <small>{count}</small>
              </button>
            ) : null;
          })}
        </nav>
      )}
      onNavigate={(next, opener) => {
        if (next === 'configuration') {
          modalOpener.current = opener;
          m.setPanel('settings');
        } else {
          setWorkspace(next);
        }
      }}
    >
      {m.error && (
        <p role="alert" className="error">
          {m.error} <button onClick={() => m.setError('')}>Dismiss</button>
        </p>
      )}
      {m.notice && <p role="status">{m.notice}</p>}
      {busy && (
        <p role="status">
          {m.progress || 'Working…'} {m.canCancel && <button onClick={m.cancel}>Cancel job</button>}
        </p>
      )}
      {workspace === 'library' && m.panel !== 'settings' && (
        <AssignedCatalogues
          catalogues={assignedCatalogues}
          busy={busy}
          onBrowse={() => setWorkspace('dats')}
        />
      )}
      <div className={workspace === 'library' && m.panel !== 'settings' && detail ? 'library-split' : undefined}>
      <fieldset
        hidden={workspace !== 'library' || m.panel === 'settings'}
        className="library-browser"
        disabled={busy || m.panel !== null}
      >
        <legend>Releases</legend>
        <div className="library-toolbar">
          <button aria-pressed={m.settings.library.view === 'list'} onClick={() => m.setView('list')}>List</button>
          <button aria-pressed={m.settings.library.view === 'grid'} onClick={() => m.setView('grid')}>Gallery</button>
          <button aria-pressed={bulk} onClick={() => setBulk(!bulk)}>{bulk ? 'Hide selection' : 'Select releases'}</button>
          <button disabled={!query.systemId} onClick={() => m.inspectSystem(query.systemId!)}>
            Inspect system
          </button>
          <button
            onClick={(event) => {
              modalOpener.current = event.currentTarget;
              m.setPanel('export');
            }}
          >
            Export
          </button>
        </div>
        <div className="library-filters">
          <label>
            Search{' '}
            <input value={query.search} onChange={(e) => m.changeFilters({ search: e.target.value })} />
          </label>
          <label>
            Identification{' '}
            <select
              value={query.identification ?? ''}
              onChange={(e) =>
                m.changeFilters({
                  identification: IDENTIFICATION_STATUSES.find((s) => s === e.target.value) ?? null
                })
              }
            >
              <option value="">Any</option>
              {IDENTIFICATION_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Completeness{' '}
            <select
              value={query.completeness ?? ''}
              onChange={(e) =>
                m.changeFilters({
                  completeness: COMPLETENESS_STATUSES.find((s) => s === e.target.value) ?? null
                })
              }
            >
              <option value="">Any</option>
              {COMPLETENESS_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Sort{' '}
            <select
              value={query.sort}
              onChange={(e) =>
                m.changeFilters({
                  sort:
                    e.target.value === 'bytes' ? 'bytes' : e.target.value === 'system' ? 'system' : 'title'
                })
              }
            >
              <option>title</option>
              <option>system</option>
              <option>bytes</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={query.descending}
              onChange={(e) => m.changeFilters({ descending: e.target.checked })}
            />{' '}
            Descending
          </label>
          <button onClick={m.search}>Apply filters</button>
        </div>
        <div className="library-selection" hidden={!bulk}>
          <p>
            {m.total} releases · {m.selected.length} selected
          </p>
          <button
            disabled={!m.selected.length}
            onClick={() =>
              window.confirm('Remove selected records? Physical files will not be deleted.') && m.remove()
            }
          >
            Remove selected
          </button>
          <button
            disabled={!m.selected.length || !query.systemId}
            onClick={() => m.assignSystem(query.systemId!)}
          >
            Assign selected to system
          </button>
          <button disabled={!m.selected.length} onClick={() => m.assignGroup(null)}>
            Ungroup selected
          </button>
          <label>
            New group <input value={m.groupTitle} onChange={(e) => m.setGroupTitle(e.target.value)} />
          </label>
          <button type="button" disabled={!m.selected.length} onClick={() => m.createGroup(m.groupTitle)}>
            Create from selection
          </button>
        </div>
        <div className="library-catalogues">
          <details hidden={!bulk}>
            <summary>Game groups</summary>
            {m.groups.map((g) => (
              <div key={g.id}>
                {g.title} ({g.romCount}){' '}
                <button disabled={!m.selected.length} onClick={() => m.assignGroup(g.id)}>
                  Assign selected
                </button>
                <button onClick={() => m.changeFilters({ gameId: g.id })}>Filter</button>
                <button disabled={!m.groupTitle.trim()} onClick={() => m.renameGroup(g.id, m.groupTitle)}>
                  Rename using group title
                </button>
                <button onClick={() => window.confirm('Remove group only?') && m.removeGroup(g.id)}>
                  Remove group
                </button>
              </div>
            ))}
            <button onClick={() => m.changeFilters({ gameId: undefined })}>Clear group filter</button>
          </details>

        </div>
        <div className="library-results">
          {m.rows.length === 0 ? (
            <p className="library-empty" role="status">
              No releases to display.
            </p>
          ) : m.settings.library.view === 'grid' ? (
            <ul className="library-card-grid">
              {m.rows.map((r) => (
                <li key={r.id} className={releaseId === r.id ? 'release-selected' : undefined}>
                  <label hidden={!bulk}>
                    <input
                      type="checkbox"
                      checked={m.selected.includes(r.id)}
                      onChange={() => m.toggle(r.id)}
                    />
                    Select {r.title}
                  </label>
                  <div className="library-card-artwork">
                    {r.boxartFilename ? (
                      <img src={`retro-art://cover/${r.boxartFilename}`} alt="" />
                    ) : (
                      <span>No artwork</span>
                    )}
                  </div>
                  <button
                    onClick={(event) => {
                      releaseOpener.current = event.currentTarget;
                      m.open(r.id);
                    }}
                  >
                    {r.title}
                  </button>
                  <span>
                    {r.systemId} · {r.gameTitle ?? '—'} · {r.fileCount} files
                  </span>
                  <span>
                    {r.identificationStatus} · {r.completeness?.status ?? 'unknown'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <table>
              <thead>
                <tr>
                  {bulk && <th>Select</th>}
                  <th>Title</th>
                  {!m.appliedQuery.systemId && <th>System</th>}
                  <th>Group</th>
                  <th>Files</th>
                  <th>Identification</th>
                  <th>Completeness</th>
                </tr>
              </thead>
              <tbody>
                {m.rows.map((r) => (
                  <tr key={r.id} className={releaseId === r.id ? 'release-selected' : undefined}>
                    {bulk && <td>
                      <input
                        aria-label={`Select ${r.title}`}
                        type="checkbox"
                        checked={m.selected.includes(r.id)}
                        onChange={() => m.toggle(r.id)}
                      />
                    </td>}
                    <td>
                      <button
                        onClick={(event) => {
                          releaseOpener.current = event.currentTarget;
                          m.open(r.id);
                        }}
                      >
                        {r.boxartFilename && <img className="release-thumbnail" src={`retro-art://cover/${r.boxartFilename}`} alt="" />}
                        {r.title}
                      </button>
                    </td>
                    {!m.appliedQuery.systemId && <td>{r.systemId}</td>}
                    <td>{r.gameTitle ?? '—'}</td>
                    <td>{r.fileCount}</td>
                    <td>{r.identificationStatus}</td>
                    <td>{r.completeness?.status ?? 'unknown'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="library-pagination">
          <button disabled={!m.canPrevious} onClick={m.previous}>
            Previous
          </button>
          <button disabled={!m.canNext} onClick={m.next}>
            Next
          </button>
        </div>
      </fieldset>
      {workspace === 'dats' && m.panel !== 'settings' && (
        <fieldset className="library-browser" disabled={busy || m.panel !== null}>
          <legend>Manage reference catalogues</legend>
          <div className="library-toolbar">
            <label>
              System{' '}
              <select
                value={datSystemId}
                onChange={(e) => setDatSystemId(e.target.value)}
              >
                <option value="">Select system</option>
                {m.systems.map((system) => (
                  <option key={system.id} value={system.id}>
                    {system.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={!m.systems.some((system) => system.id === datSystemId)}
              onClick={() =>
                m.importDat(datSystemId, () =>
                  window.confirm(
                    'Replace the existing DAT catalogue? ROM files and metadata will not change.'
                  )
                )
              }
            >
              Import DAT
            </button>
          </div>
          <table>
            <thead>
              <tr>
                <th>Catalogue</th>
                <th>Assigned system</th>
                <th>Games</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {m.dats.map((dat) => (
                <tr key={dat.id}>
                  <td>{dat.name}</td>
                  <td>{m.systems.find((system) => system.id === dat.systemId)?.name ?? dat.systemId}</td>
                  <td>{dat.games}</td>
                  <td>
                    <button
                      onClick={() => window.confirm('Remove this DAT catalogue?') && m.removeDat(dat.id)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!m.dats.length && <p>No DAT catalogues imported.</p>}
        </fieldset>
      )}
      <aside className="library-inspector" hidden={workspace !== 'library' || m.panel === 'settings'}>
        <RomDetailView key={releaseId} model={m} />
      {workspace === 'library' && m.panel === null && detail && (
        <RomProviderPanel
          key={JSON.stringify([detail?.romId ?? null, detail?.systemId ?? null])}
          preferences={m.settings.metadata}
          detail={detail}
          systemId={query.systemId}
          busy={busy}
          onApply={m.applyMetadata}
          onEnrich={m.enrich}
        />
      )}
      </aside>
      </div>
      {workspace === 'library' && m.panel === null && !detail && (
        <details><summary>Provider enrichment</summary><RomProviderPanel preferences={m.settings.metadata} detail={detail} systemId={query.systemId} busy={busy} onApply={m.applyMetadata} onEnrich={m.enrich} /></details>
      )}
      {scanOpen && (
        <ScanDialog
          systems={m.systems}
          initialSystemId={m.appliedQuery.systemId}
          onClose={() => setScanOpen(false)}
          onScan={(systemId) => {
            setScanOpen(false);
            m.scan(systemId);
          }}
        />
      )}
      {m.panel === 'settings' && (
        <SettingsPanel settings={m.settings} onClose={() => m.setPanel(null)} onSaved={m.saveSettings} />
      )}
      {m.panel === 'export' && (
        <ExportPanel
          systemId={query.systemId}
          preferences={m.settings.export}
          onPreferencesChange={m.rememberExport}
          onClose={() => m.setPanel(null)}
        />
      )}
    </AppShell>
  );
}
