import React from 'react';
import { useExport, type ExportViewModel, type ExportPanelProps } from './useExport';

export function ExportPanel(props: ExportPanelProps) {
  const model = useExport(props);
  return <ExportPanelView model={model} />;
}

export function ExportPanelView({ model }: { model: ExportViewModel }) {
  const {
    source,
    onClose,
    exporters,
    exporterId,
    discovery,
    selectExporter,
    destination,
    includeArtwork,
    mappings,
    configurationReady,
    configurationLoading,
    configurationError,
    configurationWarning,
    retryConfiguration,
    completed,
    busy,
    error,
    done,
    changeArtwork,
    changeMapping,
    choose,
    run
  } = model;
  return (
    <div className="export-overlay">
      <section className="export-panel" role="dialog" aria-modal="true" aria-label="Configuration export">
        <div className="metadata-heading">
          <div>
            <h2>Configuration export</h2>
            <small>ROMs are never copied · gamelist backups</small>
          </div>
          <button className="secondary" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
        {discovery.loading && <p role="status">Loading exporters…</p>}
        {discovery.error && (
          <p role="alert" className="error">
            {discovery.error}
          </p>
        )}
        <label>
          Exporter
          <select
            value={exporterId}
            disabled={busy || !exporters.length}
            onChange={(event) => selectExporter(event.target.value)}
          >
            {!exporters.length && <option value="">No exporters available</option>}
            {exporters.map((plugin) => (
              <option key={plugin.id} value={plugin.id}>
                {plugin.name}
              </option>
            ))}
          </select>
        </label>
        <p>
          {source
            ? 'Generate configuration for the selected collection.'
            : 'Generate configuration for all indexed collections.'}{' '}
          ROM files are not copied; place them separately at the referenced paths.
        </p>
        <div className="export-destination">
          <label>
            Destination folder
            <input readOnly value={destination} placeholder="Choose an export folder" />
          </label>
          <button className="secondary" disabled={busy} onClick={() => void choose()}>
            Browse…
          </button>
        </div>
        <label className="export-checkbox">
          <input
            type="checkbox"
            checked={includeArtwork}
            disabled={busy}
            onChange={(e) => changeArtwork(e.target.checked)}
          />{' '}
          Include cached artwork
        </label>
        <h3>System mapping</h3>
        <p>Review system mappings for the selected exporter.</p>
        {configurationLoading && <p role="status">Loading exporter configuration…</p>}
        {configurationError && (
          <>
            <p role="alert" className="error">
              {configurationError}
            </p>
            <button className="secondary" disabled={busy} onClick={retryConfiguration}>
              Retry configuration
            </button>
          </>
        )}
        {configurationWarning && <p role="status">{configurationWarning}</p>}
        <div className="export-mappings">
          {mappings.map(({ system, folder }) => (
            <label key={system}>
              <span title={system}>{system}</span>
              <input
                aria-label={`Export mapping for ${system}`}
                value={folder}
                placeholder="e.g. nes"
                maxLength={50}
                disabled={busy}
                onChange={(e) => changeMapping(system, e.target.value)}
              />
            </label>
          ))}
        </div>
        <button
          className="primary"
          disabled={busy || !destination || !configurationReady}
          onClick={() => void run()}
        >
          {busy ? 'Working…' : 'Generate / update configuration'}
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p className="identity-message" role="status">
            {done}
          </p>
        )}
        {completed && (
          <div className="export-preview">
            <p>
              Output: <code>{completed.destination}</code>
            </p>
            {!!completed.backups?.length && (
              <details open>
                <summary>Gamelist backups ({completed.backups.length})</summary>
                <ul>
                  {completed.backups.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </details>
            )}
            {!!completed.warnings?.length && (
              <details>
                <summary>Skipped games / omitted artwork ({completed.warnings.length} warnings)</summary>
                <ul>
                  {completed.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
