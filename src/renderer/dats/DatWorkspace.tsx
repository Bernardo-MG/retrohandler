import { DatBrowser } from './DatBrowser';

import type { DatWorkspaceProps } from './useDatWorkspaceView';

import { useDatWorkspaceView } from './useDatWorkspaceView';

export function DatWorkspace({
  catalogues,
  systems,
  busy,
  browseId,
  onBrowse,
  onBack,
  onImport,
  onAssign,
  onRename,
  onRemove
}: DatWorkspaceProps) {
  const {
    search,
    setSearch,
    systemFilter,
    setSystemFilter,
    selected,
    setSelected,
    importSystem,
    setImportSystem,
    assignment,
    setAssignment,
    name,
    setName,
    importOpen,
    setImportOpen,
    catalogue,
    browsing,
    filtered,
    chooseDat,
    selectCatalogue,
    removeCatalogue
  } = useDatWorkspaceView({ catalogues, browseId, onImport, onRemove });
  if (browsing) {
    return (
      <DatBrowser
        key={browsing.id}
        catalogue={browsing}
        onBack={onBack}
        busy={busy}
      />
    );
  }

  return (
    <section className="dat-workspace">
      <div className="dat-filters">
        <label>
          Search <input value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label>
          System{' '}
          <select value={systemFilter} onChange={(event) => setSystemFilter(event.target.value)}>
            <option value="">All systems</option>
            {systems.map((system) => (
              <option key={system.id} value={system.id}>
                {system.name}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" disabled={busy || !systems.length} onClick={() => setImportOpen(true)}>
          Import DAT
        </button>
      </div>
      {importOpen && (
        <fieldset className="dat-import" disabled={busy}>
          <legend>Import catalogue</legend>
          <label>
            Assigned system{' '}
            <select value={importSystem} onChange={(event) => setImportSystem(event.target.value)}>
              <option value="">Select system</option>
              {systems.map((system) => (
                <option key={system.id} value={system.id}>
                  {system.name}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => setImportOpen(false)}>Cancel</button>
          <button disabled={!systems.some((system) => system.id === importSystem)} onClick={chooseDat}>
            Choose DAT file…
          </button>
        </fieldset>
      )}
      <div className={catalogue ? 'dat-split dat-catalogue-split' : undefined}>
        <div className="dat-results">
          <table>
            <thead>
              <tr>
                <th>Catalogue</th>
                <th>Assigned system</th>
                <th>Games</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((dat) => (
                <tr key={dat.id} className={selected === dat.id ? 'release-selected' : undefined}>
                  <td>
                    <button disabled={busy} onClick={() => selectCatalogue(dat)}>
                      {dat.name}
                    </button>
                  </td>
                  <td>{systems.find((system) => system.id === dat.systemId)?.name ?? dat.systemId}</td>
                  <td>{dat.games}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && <p>No matching catalogues.</p>}
        </div>
        {catalogue && (
          <aside className="dat-inspector dat-catalogue-inspector">
            <div className="dat-catalogue-heading">
              <h3>{catalogue.name}</h3>
              <button
                className="secondary"
                aria-label="Close catalogue details"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
            <section className="dat-inspector-section">
              <h4>Overview</h4>
              <dl className="dat-catalogue-stats">
                <div>
                  <dt>Reference games</dt>
                  <dd>{catalogue.games.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Expected entries</dt>
                  <dd>{catalogue.entries.toLocaleString()}</dd>
                </div>
              </dl>
              <button className="primary" disabled={busy} onClick={() => onBrowse(catalogue.id)}>
                Browse catalogue
              </button>
            </section>
            <section className="dat-inspector-section">
              <h4>Configuration</h4>
              <div className="dat-inspector-edit">
                <label>
                  Catalogue name
                  <input
                    disabled={busy}
                    value={name}
                    maxLength={250}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <button
                  className="secondary"
                  disabled={busy || !name.trim() || name.trim() === catalogue.name}
                  onClick={() => void onRename(catalogue.id, name.trim())}
                >
                  Rename catalogue
                </button>
              </div>
              <div className="dat-inspector-edit">
                <label>
                  Assigned system
                  <select
                    disabled={busy}
                    value={assignment}
                    onChange={(event) => setAssignment(event.target.value)}
                  >
                    {systems.map((system) => (
                      <option key={system.id} value={system.id}>
                        {system.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="secondary"
                  disabled={
                    busy ||
                    assignment === catalogue.systemId ||
                    !systems.some((system) => system.id === assignment)
                  }
                  onClick={() => onAssign(catalogue.id, assignment)}
                >
                  Change system
                </button>
              </div>
            </section>
            <section className="dat-inspector-section dat-inspector-removal">
              <h4>Removal</h4>
              <p>Local ROM files and metadata will not be deleted.</p>
              <button className="secondary dat-remove" disabled={busy} onClick={removeCatalogue}>
                Remove catalogue
              </button>
            </section>
          </aside>
        )}
      </div>
    </section>
  );
}
