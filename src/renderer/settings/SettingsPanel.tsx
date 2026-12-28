import { useModalDialog } from '../hooks/useModalDialog';
import type { AppSettings, LibraryPreferences } from '../../contracts/settings/settings';
import { systemName } from '../utils/system-name';
import { formatSize } from '../utils/format-size';
import { SystemManagement } from '../systems/SystemManagement';
import { PluginManagement } from '../plugins/PluginManagement';
import { useSettings, type SettingsViewModel, type SettingsPanelProps } from './useSettings';

export function SettingsPanel(props: SettingsPanelProps) {
  const model = useSettings(props);

  return <SettingsPanelView model={model} />;
}

function SettingsPanelView({ model }: { model: SettingsViewModel }) {
  const dialog = useModalDialog();

  const {
    draft,
    metadataProviders,
    artworkProviders,
    onClose,
    storage,
    storageLoading,
    storageError,
    notice,
    error,
    busy,
    systems,
    plugins,
    confirmReset,
    mappings,
    updateLibrary,
    clearFilters,
    chooseDestination,
    removeMapping,
    refreshStorage,
    cleanup,
    clearCatalogue,
    openStorageFolder,
    save,
    reset,
    clearDestination,
    changeArtwork,
    clearMappings,
    changeMetadataStart,
    changeMetadataArtwork,
    requestReset,
    cancelReset
  } = model;

  return (
    <dialog
      ref={dialog}
      className="settings-overlay"
      aria-labelledby="settings-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onClose();
        }
      }}
    >
      <section className="settings-panel">
        <div className="metadata-heading">
          <div>
            <h2 id="settings-title">Application settings</h2>
            <small>Preferences are saved on this computer, independently of your ROM library.</small>
          </div>
          <button className="secondary" disabled={busy} onClick={onClose}>
            Close
          </button>
        </div>
        <fieldset disabled={busy} className="settings-fields">
          <SystemManagement model={systems} />
          <PluginManagement model={plugins} />
          <section className="settings-section">
            <h3>Library</h3>
            <p>RetroHandler remembers the selected system, view, sort order and filters automatically.</p>
            <div className="settings-grid">
              <label>
                Library view{' '}
                <select
                  value={draft.library.view}
                  onChange={(event) =>
                    updateLibrary({ view: event.target.value as LibraryPreferences['view'] })
                  }
                >
                  <option value="list">List / table</option>
                  <option value="grid">Gallery</option>
                </select>
              </label>
              <label>
                Sort by{' '}
                <select
                  value={draft.library.sort}
                  onChange={(event) =>
                    updateLibrary({ sort: event.target.value as LibraryPreferences['sort'] })
                  }
                >
                  <option value="title">ROM title</option>
                  <option value="system">System</option>
                  <option value="bytes">File size</option>
                </select>
              </label>
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={draft.library.descending}
                  onChange={(event) => updateLibrary({ descending: event.target.checked })}
                />{' '}
                Descending order
              </label>
            </div>
            <div className="settings-line">
              <p>
                Saved filters: {draft.library.search || 'No search'} ·{' '}
                {draft.library.identification ?? 'All identification statuses'}
              </p>
              <button className="secondary" onClick={clearFilters}>
                Clear filters
              </button>
            </div>
          </section>
          <section className="settings-section">
            <h3>Export preferences</h3>
            <p>These defaults are also updated when you change a valid option in the export dialog.</p>
            <label>
              Last destination
              <input readOnly value={draft.export.destination} placeholder="Not selected" />
            </label>
            <div className="settings-actions">
              <button className="secondary" onClick={() => void chooseDestination()}>
                Browse…
              </button>
              <button className="secondary" disabled={!draft.export.destination} onClick={clearDestination}>
                Clear destination
              </button>
            </div>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={draft.export.includeArtwork}
                onChange={(event) => changeArtwork(event.target.checked)}
              />{' '}
              Include cached artwork by default
            </label>
            <h4>System mapping overrides</h4>
            <p>
              Add or edit mappings in the export dialog. Removing an override restores the default mapping for
              that system.
            </p>
            {mappings.length ? (
              <>
                <div className="settings-mappings">
                  {mappings.map(([system, folder]) => (
                    <div className="settings-line" key={system}>
                      <span>
                        {systemName(systems.saved?.systems ?? [], system)}: <code>{folder}</code>
                      </span>
                      <button
                        className="secondary"
                        aria-label={`Remove mapping for ${system}`}
                        onClick={() => removeMapping(system)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <button className="secondary" onClick={clearMappings}>
                  Clear all overrides
                </button>
              </>
            ) : (
              <p>No custom mappings saved.</p>
            )}
          </section>
          <section className="settings-section">
            <h3>Metadata and artwork</h3>
            <div className="settings-grid">
              <label>
                Game editor opens at{' '}
                <select
                  value={draft.metadata.startWith}
                  onChange={(event) =>
                    changeMetadataStart(event.target.value as AppSettings['metadata']['startWith'])
                  }
                >
                  <option value="manual">Manual metadata fields</option>
                  {draft.metadata.startWith !== 'manual' &&
                    !metadataProviders.some((plugin) => plugin.id === draft.metadata.startWith) && (
                      <option value={draft.metadata.startWith}>
                        {draft.metadata.startWith} (unavailable)
                      </option>
                    )}
                  {metadataProviders.map((plugin) => (
                    <option key={plugin.id} value={plugin.id}>
                      {plugin.name} search
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Artwork section{' '}
                <select
                  value={draft.metadata.artwork}
                  onChange={(event) =>
                    changeMetadataArtwork(event.target.value as AppSettings['metadata']['artwork'])
                  }
                >
                  <option value="saved-only">Show saved artwork; hide search</option>
                  {draft.metadata.artwork !== 'saved-only' &&
                    !artworkProviders.some((plugin) => plugin.id === draft.metadata.artwork) && (
                      <option value={draft.metadata.artwork}>{draft.metadata.artwork} (unavailable)</option>
                    )}
                  {artworkProviders.map((plugin) => (
                    <option key={plugin.id} value={plugin.id}>
                      Show {plugin.name} search
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>Settings never automatically download or apply metadata or artwork.</p>
          </section>
          <section className="settings-section">
            <h3>Storage and cache</h3>
            {storageLoading && <p role="status">Reading storage information…</p>}
            {storage && (
              <>
                <dl className="settings-paths">
                  <dt>Library database</dt>
                  <dd>{storage.databasePath}</dd>
                  <dt>Database size (including SQLite sidecar files)</dt>
                  <dd>
                    {storage.databaseBytes === null ? 'Unavailable' : formatSize(storage.databaseBytes)}
                  </dd>
                  <dt>Settings file</dt>
                  <dd>{storage.settingsPath}</dd>
                  <dt>Artwork cache</dt>
                  <dd>{storage.artworkPath}</dd>
                </dl>
                {storage.providerCaches.map((provider) => (
                  <p key={provider.id}>
                    {provider.name} catalogue:{' '}
                    {provider.bytes === null ? 'Unavailable' : formatSize(provider.bytes)}.{' '}
                    {provider.clearable && (
                      <button
                        className="secondary"
                        disabled={storageLoading || provider.bytes === 0}
                        onClick={() => void clearCatalogue(provider.id)}
                      >
                        Clear catalogue…
                      </button>
                    )}
                  </p>
                ))}
                <p>
                  Managed cache: {storage.artworkFiles.toLocaleString()} files ·{' '}
                  {formatSize(storage.artworkBytes)}.
                </p>
                <p>
                  Eligible for cleanup: {storage.reclaimableFiles.toLocaleString()} files ·{' '}
                  {formatSize(storage.reclaimableBytes)}.
                </p>
              </>
            )}
            <p>
              Only unreferenced cached artwork at least seven days old and abandoned artwork downloads at
              least one day old can be removed. ROMs, saved metadata, referenced artwork and other files are
              retained.
            </p>
            <div className="settings-actions">
              <button className="secondary" disabled={storageLoading} onClick={() => void refreshStorage()}>
                Refresh storage
              </button>
              <button className="secondary" onClick={() => void openStorageFolder()}>
                Open application data folder
              </button>
              <button
                className="secondary"
                disabled={storageLoading || !storage?.reclaimableFiles}
                onClick={() => void cleanup()}
              >
                Clean unused artwork…
              </button>
            </div>
            {notice && (
              <p className="identity-message" role="status">
                {notice}
              </p>
            )}
            {storageError && (
              <p className="error" role="alert">
                {storageError}
              </p>
            )}
          </section>
          <section className="settings-section">
            <h3>Restore defaults</h3>
            <p>
              Reset library preferences, metadata preferences, export options and window geometry. This does
              not delete ROMs, the database, game metadata, or artwork.
            </p>
            {!confirmReset ? (
              <button className="secondary" onClick={requestReset}>
                Restore defaults…
              </button>
            ) : (
              <div className="settings-line">
                <strong>Discard all saved preferences?</strong>
                <div className="settings-actions">
                  <button className="secondary" onClick={cancelReset}>
                    Cancel
                  </button>
                  <button className="primary" onClick={() => void reset()}>
                    Reset preferences
                  </button>
                </div>
              </div>
            )}
          </section>
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="settings-footer">
          <button className="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={busy} onClick={() => void save()}>
            {busy ? 'Working…' : 'Save settings'}
          </button>
        </div>
      </section>
    </dialog>
  );
}
