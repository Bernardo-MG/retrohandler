import { useModalDialog } from '../hooks/useModalDialog';
import { MAX_EXPORT_MAPPING_LENGTH } from '../../contracts/plugins/export';
import { useExport, type ExportViewModel, type ExportPanelProps } from './useExport';

export function ExportPanel(props: ExportPanelProps) {
  const model = useExport(props);

  return <ExportPanelView model={model} />;
}

function ExportPanelView({ model }: { model: ExportViewModel }) {
  const dialog = useModalDialog();

  const {
    systemId,
    onClose,
    exporters,
    exporterId,
    discovery,
    selectExporter,
    destination,
    includeArtwork,
    mappings,
    canExport,
    configurationLoading,
    configurationError,
    configurationWarning,
    retryConfiguration,
    review,
    collisionSelections,
    selectCollisionRom,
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
    <dialog
      ref={dialog}
      className="export-overlay"
      aria-label="Configuration export"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onClose();
        }
      }}
    >
      <section className="export-panel">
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
          {systemId
            ? 'Generate configuration for the selected system.'
            : 'Generate configuration for all indexed systems.'}{' '}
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
          {mappings.map(({ systemId, name, folder }) => (
            <label key={systemId}>
              <span title={systemId}>{name}</span>
              <input
                aria-label={`Export mapping for ${name}`}
                value={folder}
                placeholder="System mapping"
                maxLength={MAX_EXPORT_MAPPING_LENGTH}
                disabled={busy}
                onChange={(e) => changeMapping(systemId, e.target.value)}
              />
            </label>
          ))}
        </div>
        {review && (
          <div className="export-preview">
            <h3>Resolve export conflicts</h3>
            <p role="status">
              {review.exportableRoms} exportable ROMs · {review.skippedRoms} ROMs to skip
            </p>
            {!!review.warnings.length && (
              <details open>
                <summary>ROM warnings ({review.warnings.length})</summary>
                <ul>
                  {review.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              </details>
            )}
            {!!review.collisions.length && (
              <>
                <p>Choose one ROM for each conflicting destination path.</p>
                {review.collisions.map((collision) => (
                  <label key={collision.path}>
                    <code>{collision.path}</code>
                    <select
                      aria-label={`ROM for ${collision.path}`}
                      value={collisionSelections[collision.path] ?? ''}
                      disabled={busy}
                      onChange={(event) => selectCollisionRom(collision.path, event.target.value)}
                    >
                      <option value="">Choose a ROM</option>
                      {collision.candidates.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.path} (ROM directory: {candidate.source})
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </>
            )}
          </div>
        )}
        <button className="primary" disabled={!canExport} onClick={() => void run()}>
          {busy ? 'Working…' : review ? 'Export selected ROMs' : 'Generate / update configuration'}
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
    </dialog>
  );
}
