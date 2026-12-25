import type { SettingsSnapshot } from '../../contracts/settings';
import { RomDetailView } from './RomDetailView';
import { IDENTIFICATION_STATUSES, COMPLETENESS_STATUSES } from '../../contracts/identification';
import { ExportPanel } from '../features/export/ExportPanel';
import { SettingsPanel } from '../features/settings/SettingsPanel';
import { RomProviderPanel } from './RomProviderPanel';
import { useLibraryApp } from './useLibraryApp';

export function LibraryApp({ initial }: { initial: SettingsSnapshot }) {
  const m = useLibraryApp(initial);
  const { query, detail, busy } = m;
  return (
    <div className="app">
      <main className="library-workspace">
        <h1>RetroHandler — Library</h1>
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
        <fieldset disabled={busy || m.panel !== null}>
          <legend>Library</legend>
          <label>
            System{' '}
            <select
              value={query.systemId ?? ''}
              onChange={(e) => m.setQuery({ ...query, systemId: e.target.value || null })}
            >
              <option value="">All systems</option>
              {m.systems.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button disabled={!query.systemId} onClick={() => m.scan(query.systemId!)}>
            Scan folder
          </button>
          <button disabled={!query.systemId} onClick={() => m.inspectSystem(query.systemId!)}>
            Inspect system
          </button>
          <button onClick={() => m.setPanel('settings')}>Settings</button>
          <button onClick={() => m.setPanel('export')}>Export</button>
          <label>
            Search{' '}
            <input value={query.search} onChange={(e) => m.setQuery({ ...query, search: e.target.value })} />
          </label>
          <label>
            Identification{' '}
            <select
              value={query.identification ?? ''}
              onChange={(e) =>
                m.setQuery({
                  ...query,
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
                m.setQuery({
                  ...query,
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
                m.setQuery({
                  ...query,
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
              onChange={(e) => m.setQuery({ ...query, descending: e.target.checked })}
            />{' '}
            Descending
          </label>
          <button onClick={m.search}>Apply filters</button>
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
          <details>
            <summary>Game groups</summary>
            {m.groups.map((g) => (
              <div key={g.id}>
                {g.title} ({g.romCount}){' '}
                <button disabled={!m.selected.length} onClick={() => m.assignGroup(g.id)}>
                  Assign selected
                </button>
                <button onClick={() => m.setQuery({ ...query, gameId: g.id })}>Filter</button>
                <button disabled={!m.groupTitle.trim()} onClick={() => m.renameGroup(g.id, m.groupTitle)}>
                  Rename using group title
                </button>
                <button onClick={() => window.confirm('Remove group only?') && m.removeGroup(g.id)}>
                  Remove group
                </button>
              </div>
            ))}
            <button onClick={() => m.setQuery({ ...query, gameId: undefined })}>Clear group filter</button>
          </details>
          <details>
            <summary>DAT catalogues</summary>
            <button onClick={m.importDat}>Import DAT</button>
            {m.dats.map((d) => (
              <div key={d.id}>
                {d.name} — {d.games} releases{' '}
                <button onClick={() => window.confirm('Remove this DAT catalogue?') && m.removeDat(d.id)}>
                  Remove
                </button>
              </div>
            ))}
          </details>
          <table>
            <thead>
              <tr>
                <th>Select</th>
                <th>Title</th>
                <th>System</th>
                <th>Group</th>
                <th>Files</th>
                <th>Identification</th>
                <th>Completeness</th>
              </tr>
            </thead>
            <tbody>
              {m.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <input
                      aria-label={`Select ${r.title}`}
                      type="checkbox"
                      checked={m.selected.includes(r.id)}
                      onChange={() => m.toggle(r.id)}
                    />
                  </td>
                  <td>
                    <button onClick={() => m.open(r.id)}>{r.title}</button>
                  </td>
                  <td>{r.systemId}</td>
                  <td>{r.gameTitle ?? '—'}</td>
                  <td>{r.fileCount}</td>
                  <td>{r.identificationStatus}</td>
                  <td>{r.completeness?.status ?? 'unknown'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            disabled={query.offset === 0}
            onClick={() => m.page(Math.max(0, query.offset - query.limit))}
          >
            Previous
          </button>
          <button
            disabled={query.offset + query.limit >= m.total}
            onClick={() => m.page(query.offset + query.limit)}
          >
            Next
          </button>
        </fieldset>
        <RomDetailView model={m} />
        {m.panel === null && (
          <RomProviderPanel
            key={JSON.stringify([detail?.romId ?? null, detail?.systemId ?? null])}
            detail={detail}
            systemId={query.systemId}
            busy={busy}
            onApply={m.applyMetadata}
            onEnrich={m.enrich}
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
      </main>
    </div>
  );
}
