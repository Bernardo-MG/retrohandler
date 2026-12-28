import { useState } from 'react';
import type { DatCatalogueSummary } from '../../domain/model/dat-catalogue';
import { DatBrowser } from './DatBrowser';

interface DatWorkspaceProps {
  readonly catalogues: readonly DatCatalogueSummary[];
  readonly systems: readonly { id: string; name: string }[];
  readonly busy: boolean;
  readonly browseId: number | null;
  onBrowse(id: number | null): void;
  onBack(): void;
  onOpenRom(id: string): void;
  onImport(systemId: string, confirmReplacement: () => boolean): void;
  onAssign(id: number, systemId: string): void;
  onRemove(id: number): void;
}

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
  onRemove
}: DatWorkspaceProps) {
  const [search, setSearch] = useState('');
  const [systemFilter, setSystemFilter] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [importSystem, setImportSystem] = useState('');
  const [assignment, setAssignment] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const catalogue = catalogues.find((dat) => dat.id === selected);
  const browsing = catalogues.find((dat) => dat.id === browseId);
  const filtered = catalogues.filter(
    (dat) =>
      (!systemFilter || dat.systemId === systemFilter) &&
      dat.name.toLowerCase().includes(search.toLowerCase())
  );

  if (browsing) {
    return <DatBrowser key={browsing.id} catalogue={browsing} onBack={onBack} onOpenRom={onOpenRom} />;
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
        <fieldset disabled={busy}>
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
          <button
            disabled={!systems.some((system) => system.id === importSystem)}
            onClick={() => {
              setImportOpen(false);
              onImport(importSystem, () =>
                window.confirm('Replace the existing DAT catalogue? ROM files and metadata will not change.')
              );
            }}
          >
            Choose DAT file…
          </button>
        </fieldset>
      )}
      <div className={catalogue ? 'dat-split' : undefined}>
        <div>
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
                    <button
                      disabled={busy}
                      onClick={() => {
                        setSelected(dat.id);
                        setAssignment(dat.systemId);
                      }}
                    >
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
          <aside className="dat-inspector">
            <button onClick={() => setSelected(null)}>Close details</button>
            <h3>{catalogue.name}</h3>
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
            <button
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm('Remove this catalogue? Local ROM files and metadata will not be deleted.')
                ) {
                  onRemove(catalogue.id);
                }
              }}
            >
              Remove catalogue
            </button>
          </aside>
        )}
      </div>
    </section>
  );
}
