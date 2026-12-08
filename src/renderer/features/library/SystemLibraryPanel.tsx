import React from 'react';
import { Folder, Gamepad2, Trash2 } from 'lucide-react';
import type { RomSourceInfo, SystemCount, SystemDefinition } from '../../../shared';
import { systemName } from '../../utils/system-name';

interface Props {
  romSources: readonly RomSourceInfo[];
  systems: readonly SystemDefinition[];
  counts: readonly SystemCount[];
  selected: string | null;
  busy: boolean;
  select(systemId: string | null): void;
  remove(source: string): Promise<void>;
}

export function SystemLibraryPanel({ romSources, systems, counts, selected, busy, select, remove }: Props) {
  const ids = new Set(systems.map((system) => system.id));
  for (const row of counts) {
    ids.add(row.systemId);
  }
  for (const source of romSources) {
    ids.add(source.systemId);
  }
  if (selected !== null) {
    ids.add(selected);
  }
  const systemIds = [...ids].sort((a, b) => systemName(systems, a).localeCompare(systemName(systems, b)));
  const countById = new Map(counts.map((row) => [row.systemId, row.count]));
  const total = counts.reduce((sum, row) => sum + row.count, 0);

  function forget(source: RomSourceInfo): void {
    if (
      window.confirm(`Forget “${source.rootPath}” from RetroHandler? Your ROM files will not be deleted.`)
    ) {
      void remove(source.rootPath);
    }
  }

  return (
    <section className="systems-panel" aria-label="Library systems">
      <div className="nav-title">SYSTEMS</div>
      <button
        className={`system-item ${selected === null ? 'selected' : ''}`}
        aria-pressed={selected === null}
        disabled={busy}
        onClick={() => select(null)}
      >
        <Gamepad2 size={15} /> <span className="system-label">All systems</span>
        <span>{total.toLocaleString()}</span>
      </button>
      {systemIds.map((id) => (
        <div key={id}>
          <button
            className={`system-item ${selected === id ? 'selected' : ''}`}
            aria-pressed={selected === id}
            disabled={busy}
            onClick={() => select(id)}
          >
            <Gamepad2 size={15} />
            <span className="system-label" title={systemName(systems, id)}>
              {systemName(systems, id)}
            </span>
            <span>{(countById.get(id) ?? 0).toLocaleString()}</span>
          </button>
          {romSources
            .filter((source) => source.systemId === id)
            .map((source) => (
              <div className="system-directory" key={source.rootPath}>
                <Folder size={13} />
                <span title={source.rootPath}>{source.rootPath}</span>
                <button
                  disabled={busy}
                  aria-label={`Remove ${source.rootPath} from library`}
                  title="Forget ROM directory (ROM files untouched)"
                  onClick={() => forget(source)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
        </div>
      ))}
    </section>
  );
}
