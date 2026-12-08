import React from 'react';
import { Folder, Pencil, Trash2, X } from 'lucide-react';
import { systemName } from '../../utils/system-name';
import { useSource, type SourceViewModel, type SourcePanelProps } from './useSource';

export function SourcePanel(props: SourcePanelProps) {
  const model = useSource(props);
  return <SourcePanelView model={model} />;
}

function SourcePanelView({ model }: { model: SourceViewModel }) {
  const {
    romSources,
    systems,
    selected,
    busy,
    select,
    editing,
    label,
    saving,
    error,
    totalGames,
    setLabel,
    beginRename,
    cancelRename,
    submitName,
    forget
  } = model;
  return (
    <section className="sources-panel" aria-label="ROM sources">
      <div className="nav-title">ROM SOURCES</div>
      <button
        className={`source-item ${selected === null ? 'selected' : ''}`}
        onClick={() => select(null)}
      >
        <Folder size={15} /> All ROM sources <span>{totalGames.toLocaleString()}</span>
      </button>
      {romSources.map((romSource) => (
        <div className="source-entry" key={romSource.rootPath}>
            {editing === romSource.rootPath ? (
              <form className="rename-form" onSubmit={(event) => submitName(event, romSource)}>
                <input
                  aria-label="ROM source name"
                  maxLength={120}
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <button type="submit" disabled={saving}>
                  Save
                </button>
                <button type="button" aria-label="Cancel rename" onClick={cancelRename}>
                  <X size={14} />
                </button>
              </form>
            ) : (
              <>
                <button
                  title={romSource.rootPath}
                  className={`source-item ${selected === romSource.rootPath ? 'selected' : ''}`}
                  onClick={() => select(romSource.rootPath)}
                >
                  <Folder size={15} />
                  <span className="source-label">
                    {systemName(systems, romSource.systemId)} ·{' '}
                    {romSource.label}
                  </span>
                  <span>{romSource.gameCount.toLocaleString()}</span>
                </button>
                <div className="source-actions">
                  <button
                    disabled={busy || saving}
                    aria-label={`Rename ${romSource.label}`}
                    title="Rename"
                    onClick={() => beginRename(romSource)}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    disabled={busy || saving}
                    aria-label={`Remove ${romSource.label} from library`}
                    title="Forget ROM source (ROM files untouched)"
                    onClick={() => forget(romSource)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </>
            )}
        </div>
      ))}
      {error && <small role="alert">{error}</small>}
    </section>
  );
}
