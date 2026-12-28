import { capabilityLabel } from './plugin-management-model';
import type { usePluginManagement } from './usePluginManagement';

/** Plugin configurations are saved independently of application preferences. */
export function PluginManagement({ model }: { model: ReturnType<typeof usePluginManagement> }) {
  const { plugins, plugin, selected, saved, rows, busy, error, notice, dirty, confirmReset } = model;

  return (
    <section className="settings-section">
      <h3>Plugins</h3>
      <p>Manage installed plugins and system mappings. Save these changes separately from preferences.</p>
      {busy && <p role="status">Working…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="configuration-list">
        <button className="secondary" disabled={!model.canSelect} onClick={model.reload}>
          Refresh plugins
        </button>
        <table>
          <thead>
            <tr>
              <th>Plugin</th>
              <th>Description</th>
              <th>Capabilities</th>
            </tr>
          </thead>
          <tbody>
            {plugins.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <button
                    className="configuration-row"
                    aria-pressed={selected === entry.id}
                    disabled={!model.canSelect}
                    onClick={() => model.select(entry.id)}
                  >
                    {entry.name}
                  </button>
                </td>
                <td>{entry.description}</td>
                <td>{entry.capabilities.map(capabilityLabel).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plugin?.description && <p>{plugin.description}</p>}
      {plugin && plugin.capabilities.length > 0 && (
        <p>{plugin.capabilities.map(capabilityLabel).join(' · ')}</p>
      )}
      {plugin && !plugin.configurable && <p>This plugin has no editable configuration.</p>}
      {saved && (
        <>
          <h4>System mappings</h4>
          <p>Use stable IDs from Systems. Removing a mapping does not delete systems, ROMs or metadata.</p>
          {saved.kind === 'string-array' && <p>Enter one mapping value per line.</p>}
          {saved.warning && (
            <p className="error" role="alert">
              {saved.warning} — configuration is read-only.
            </p>
          )}
          <fieldset className="settings-fields" disabled={!model.editable}>
            {rows.map((row) => (
              <div className="settings-grid settings-mapping-row" key={row.key}>
                <label>
                  System ID
                  <input
                    value={row.systemId}
                    onChange={(event) => model.changeRow(row.key, { systemId: event.target.value })}
                  />
                </label>
                <label>
                  {saved.label}
                  {saved.kind === 'string-array' ? (
                    <textarea
                      rows={3}
                      value={row.value}
                      onChange={(event) => model.changeRow(row.key, { value: event.target.value })}
                    />
                  ) : (
                    <input
                      value={row.value}
                      onChange={(event) => model.changeRow(row.key, { value: event.target.value })}
                    />
                  )}
                </label>
                <button
                  className="secondary"
                  aria-label={`Remove mapping for ${row.systemId || 'new system'}`}
                  onClick={() => model.remove(row.key)}
                >
                  Remove mapping
                </button>
              </div>
            ))}
            <button className="secondary" onClick={model.add}>
              Add mapping
            </button>
            {dirty && (
              <p role="status">Unsaved plugin changes. Save or discard before selecting another plugin.</p>
            )}
            <div className="settings-actions">
              <button className="primary" disabled={!dirty} onClick={model.save}>
                Save plugin configuration
              </button>
              <button className="secondary" disabled={!dirty} onClick={model.discard}>
                Discard changes
              </button>
              <button className="secondary" onClick={model.requestReset}>
                Restore plugin defaults…
              </button>
            </div>
          </fieldset>
          {confirmReset && (
            <div className="settings-line">
              <p>Replace this plugin's configuration with its bundled defaults?</p>
              <button className="secondary" disabled={busy} onClick={model.cancelReset}>
                Cancel
              </button>
              <button className="primary" disabled={busy} onClick={model.reset}>
                Restore defaults
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
