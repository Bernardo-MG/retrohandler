import { useState } from 'react';
import { formatSize } from '../utils/format-size';
import { SystemManagement } from '../systems/SystemManagement';
import { PluginManagement } from '../plugins/PluginManagement';
import { useSettings, type SettingsPanelProps } from './useSettings';

const sections = ['Systems', 'Plugins', 'Storage'] as const;

export function SettingsPanel(props: SettingsPanelProps) {
  const [section, setSection] = useState<(typeof sections)[number]>('Systems');
  const model = useSettings(props);
  const {
    onClose,
    storage,
    storageLoading,
    storageError,
    notice,
    busy,
    systems,
    plugins,
    refreshStorage,
    cleanup,
    clearCatalogue,
    openStorageFolder
  } = model;
  const dirty = systems.dirty || plugins.dirty;

  function close() {
    if (!dirty || window.confirm('Discard unsaved configuration changes?')) {
      onClose();
    }
  }

  return (
    <section className="settings-panel" aria-label="Configuration">
      <nav className="configuration-navigation" aria-label="Configuration sections">
        {sections.map((entry) => (
          <button
            key={entry}
            className="secondary"
            aria-current={section === entry ? 'page' : undefined}
            disabled={busy}
            onClick={() => setSection(entry)}
          >
            {entry}
          </button>
        ))}
        <button className="secondary configuration-close" disabled={busy} onClick={close}>
          Close
        </button>
      </nav>
      <fieldset disabled={busy} className="settings-fields">
        {section === 'Systems' && <SystemManagement model={systems} />}
        {section === 'Plugins' && <PluginManagement model={plugins} />}
        {section === 'Storage' && (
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
        )}
      </fieldset>
      {dirty && (
        <p role="status">Unsaved configuration changes. Save or discard them in the relevant section.</p>
      )}
    </section>
  );
}
