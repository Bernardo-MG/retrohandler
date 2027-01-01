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
  onOpenRom,
  onImport,
  onAssign,
  onRename,
  onRemove,
  onMatch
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
        onOpenRom={onOpenRom}
        busy={busy}
        onMatch={() => onMatch(browsing.id)}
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
      <div className={catalogue ? 'dat-split' : undefined}>
        <div className="dat-results">
          <table>
            <thead>
              <tr>
                <th>Catalogue</th>
                <th>Assigned system</th>
                <th>Games</th>
                <th>Matching</th>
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
                  <td>
                    <button className="dat-match-action" disabled={busy} onClick={() => void onMatch(dat.id)}>
                      Match releases
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && <p>No matching catalogues.</p>}
        </div>
        {catalogue && (
          <aside className="dat-inspector">
            <button onClick={() => setSelected(null)}>Close details</button>
            <h3>{catalogue.name}</h3>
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
              disabled={busy || !name.trim() || name.trim() === catalogue.name}
              onClick={() => void onRename(catalogue.id, name.trim())}
            >
              Rename catalogue
            </button>
            <p>
              {catalogue.games} reference games · {catalogue.entries} expected entries
            </p>
            <button disabled={busy} onClick={() => onBrowse(catalogue.id)}>
              Browse catalogue
            </button>
            <label>
              Assigned system{' '}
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
              disabled={
                busy ||
                assignment === catalogue.systemId ||
                !systems.some((system) => system.id === assignment)
              }
              onClick={() => onAssign(catalogue.id, assignment)}
            >
              Change system
            </button>
            <button
              disabled={busy}
              onClick={() =>
                onImport(catalogue.systemId, () => window.confirm('Replace the existing DAT catalogue?'))
              }
            >
              Import replacement…
            </button>
            <button disabled={busy} onClick={removeCatalogue}>
              Remove catalogue
            </button>
          </aside>
        )}
      </div>
    </section>
  );
}
