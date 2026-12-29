import type { SettingsSnapshot } from '../../contracts/settings/settings';
import { RomDetailView } from './RomDetailView';
import { IDENTIFICATION_STATUSES, COMPLETENESS_STATUSES } from '../../contracts/identification';
import { ExportPanel } from '../export/ExportPanel';
import { SettingsPanel } from '../settings/SettingsPanel';
import { RomProviderPanel } from './RomProviderPanel';
import { ScanDialog } from './ScanDialog';
import { AppShell } from '../app/AppShell';
import { DatWorkspace } from '../dats/DatWorkspace';
import { AssignedCatalogues } from './AssignedCatalogues';

import type { LibraryEntry } from '../../contracts/library/library-browse';
import { useLibraryAppView } from './useLibraryAppView';

function releaseStatus(entry: LibraryEntry) {
  if (entry.identificationStatus === 'ambiguous') {
    return 'ambiguous';
  }
  if (entry.identificationStatus === 'verified' || entry.identificationStatus === 'probable') {
    return entry.completeness?.status ?? 'unknown';
  }
  return 'unknown';
}

export function LibraryApp({ initial }: { initial: SettingsSnapshot }) {
  const {
    bulk,
    setBulk,
    scanOpen,
    setScanOpen,
    browseId,
    workspace,
    m,
    query,
    detail,
    busy,
    assignedCatalogues,
    systemName,
    releaseCount,
    releaseId,
    selectAllSystems,
    selectSystem,
    navigate,
    browseAssigned,
    openExport,
    openRelease,
    browseDat,
    backFromDat,
    openDatRom,
    scan,
    identify
  } = useLibraryAppView(initial);
  return (
    <AppShell
      workspace={m.panel === 'settings' ? 'configuration' : workspace}
      navigationDisabled={busy || m.panel !== null || scanOpen}
      heading={workspace === 'library' && m.panel !== 'settings' ? (systemName ?? 'Library') : undefined}
      subtitle={workspace === 'library' && m.panel !== 'settings' ? `${releaseCount.toLocaleString()} releases` : undefined}
      actions={
        workspace === 'library' &&
        m.panel !== 'settings' && (
          <div className="library-toolbar">
            <button
              className="primary"
              disabled={busy || m.panel !== null || scanOpen || !m.systems.length}
              onClick={() => setScanOpen(true)}
            >
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 7V5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v3M3 11v8a2 2 0 0 0 2 2h7" />
                <circle cx="17" cy="16" r="4" />
                <path d="m20 19 2 2" />
              </svg>
              Scan ROMs
            </button>
            <button
              disabled={busy || m.panel !== null || scanOpen || !m.appliedQuery.systemId}
              onClick={identify}
            >
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 3h12l4 4v14H4zM16 3v5h4" />
                <path d="m8 14 3 3 5-6" />
              </svg>
              Identify ROMs
            </button>
          </div>
        )
      }
      sidebar={
        workspace === 'library' &&
        m.panel !== 'settings' && (
          <nav className="library-systems" aria-label="Library systems">
            <h2>Systems</h2>
            <button
              aria-current={m.appliedQuery.systemId === null ? 'page' : undefined}
              disabled={busy || m.panel !== null}
              onClick={selectAllSystems}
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
                  onClick={() => selectSystem(system.id)}
                >
                  <span>{system.name}</span>
                  <small>{count}</small>
                </button>
              ) : null;
            })}
          </nav>
        )
      }
      onNavigate={navigate}
    >
      {m.error && (
        <p role="alert" className="error">
          {m.error} <button onClick={() => m.setError('')}>Dismiss</button>
        </p>
      )}
      {m.notice && <p role="status">{m.notice}</p>}
      {busy && (
        <div className="library-job-status">
          <div className="library-job-message">
            <span role="status">{m.progress || 'Working…'}</span>
            {m.canCancel && <button onClick={m.cancel}>Cancel job</button>}
          </div>
          <progress aria-label="Operation in progress" />
        </div>
      )}
      {workspace === 'library' && m.panel !== 'settings' && (
        <AssignedCatalogues catalogues={assignedCatalogues} busy={busy} onBrowse={browseAssigned} />
      )}
      <div
        className={workspace === 'library' && m.panel !== 'settings' && detail ? 'library-split' : undefined}
      >
        <fieldset
          hidden={workspace !== 'library' || m.panel === 'settings'}
          className="library-browser"
          disabled={busy || m.panel !== null}
        >
          <legend className="library-visually-hidden">Releases</legend>
          <div className="library-toolbar library-view-toolbar">
            <button aria-pressed={m.settings.library.view === 'list'} onClick={() => m.setView('list')}>
              <span aria-hidden="true">☰</span> List
            </button>
            <button aria-pressed={m.settings.library.view === 'grid'} onClick={() => m.setView('grid')}>
              <span aria-hidden="true">▦</span> Gallery
            </button>
            <button aria-pressed={bulk} onClick={() => setBulk(!bulk)}>
              {bulk ? 'Hide selection' : 'Select releases'}
            </button>
            <button onClick={openExport}>Export</button>
          </div>
          <div className="library-filters">
            <label className="library-search">
              <span className="library-visually-hidden">Search releases</span>
              <input
                placeholder="Search releases…"
                value={query.search}
                onChange={(e) => m.changeFilters({ search: e.target.value })}
              />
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
                <option value="title">Title</option>
                <option value="system">System</option>
                <option value="bytes">Size</option>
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
                    <button onClick={(event) => openRelease(event, r.id)}>{r.title}</button>
                    <span>
                      {r.systemId} · {r.gameTitle ?? '—'} · {r.fileCount} files
                    </span>
                    <span className="release-status" data-status={releaseStatus(r)}>
                      {releaseStatus(r)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <table>
                <thead>
                  <tr>
                    {bulk && <th className="release-select-column">Select</th>}
                    <th className="release-title-column">Title</th>
                    {!m.appliedQuery.systemId && <th>System</th>}
                    <th className="release-group-column">Group</th>
                    <th className="release-files-column">Files</th>
                    <th className="release-status-column">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {m.rows.map((r) => (
                    <tr key={r.id} className={releaseId === r.id ? 'release-selected' : undefined}>
                      {bulk && (
                        <td>
                          <input
                            aria-label={`Select ${r.title}`}
                            type="checkbox"
                            checked={m.selected.includes(r.id)}
                            onChange={() => m.toggle(r.id)}
                          />
                        </td>
                      )}
                      <td>
                        <button className="release-title" onClick={(event) => openRelease(event, r.id)}>
                          {r.boxartFilename && <img src={`retro-art://cover/${r.boxartFilename}`} alt="" />}
                          <span>{r.title}</span>
                        </button>
                      </td>
                      {!m.appliedQuery.systemId && <td>{r.systemId}</td>}
                      <td>{r.gameTitle ?? '—'}</td>
                      <td>{r.fileCount}</td>
                      <td>
                        <span className="release-status" data-status={releaseStatus(r)}>
                          {releaseStatus(r)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="library-pagination">
            <span>
              {m.total ? (m.appliedQuery.offset + 1).toLocaleString() : '0'}–
              {Math.min(m.appliedQuery.offset + m.rows.length, m.total).toLocaleString()} of{' '}
              {m.total.toLocaleString()} releases
            </span>
            <button disabled={!m.canPrevious} onClick={m.previous}>
              ‹ Previous
            </button>
            <button disabled={!m.canNext} onClick={m.next}>
              Next ›
            </button>
          </div>
        </fieldset>
        {workspace === 'dats' && m.panel !== 'settings' && (
          <DatWorkspace
            catalogues={m.dats}
            systems={m.systems}
            busy={busy}
            browseId={browseId}
            onBrowse={browseDat}
            onBack={backFromDat}
            onOpenRom={openDatRom}
            onImport={m.importDat}
            onAssign={m.assignDatSystem}
            onRemove={m.removeDat}
          />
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
        <details>
          <summary>Provider enrichment</summary>
          <RomProviderPanel
            preferences={m.settings.metadata}
            detail={detail}
            systemId={query.systemId}
            busy={busy}
            onApply={m.applyMetadata}
            onEnrich={m.enrich}
          />
        </details>
      )}
      {scanOpen && (
        <ScanDialog
          systems={m.systems}
          initialSystemId={m.appliedQuery.systemId}
          onClose={() => setScanOpen(false)}
          onScan={scan}
        />
      )}
      {m.panel === 'settings' && <SettingsPanel onClose={() => m.setPanel(null)} />}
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
