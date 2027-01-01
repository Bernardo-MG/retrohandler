import type { SystemDefinition } from '../../contracts/systems';
import { type useSystemManagement, useSystemFields, useSystemListField } from './useSystemManagement';

/** Catalogue changes are saved separately from application preferences. */
import { useSystemManagementView } from './useSystemManagementView';

export function SystemManagement({ model }: { model: ReturnType<typeof useSystemManagement> }) {
  const {
    search,
    setSearch,
    draft,
    selected,
    busy,
    error,
    warning,
    confirmReset,
    notice,
    system,
    dirty,
    select,
    changeSystem,
    discard,
    requestReset,
    cancelReset,
    save,
    reset,
    addSystem
  } = useSystemManagementView(model);
  return (
    <section className="settings-section">
      <h3>Systems</h3>
      <p>Manage system recognition. Save these changes separately from application settings.</p>
      {!draft && !error && <p role="status">Loading systems…</p>}
      {warning && (
        <p className="error" role="alert">
          {warning}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {draft && (
        <fieldset className="settings-fields" disabled={busy || !!warning}>
          <div className="configuration-split">
            <div className="configuration-list">
              <div className="settings-line">
                <input
                  aria-label="Search systems"
                  placeholder="Search systems"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <button className="primary" onClick={addSystem}>
                  Add system
                </button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>System</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.systems
                    .filter((entry) => entry.name.toLowerCase().includes(search.toLowerCase()))
                    .map((entry) => (
                      <tr key={entry.id}>
                        <td>
                          <button
                            className="configuration-row"
                            aria-pressed={selected === entry.id}
                            onClick={() => select(entry.id)}
                          >
                            {entry.name}
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="configuration-editor">
              {system ? (
                <SystemFields key={system.id} system={system} update={changeSystem} />
              ) : (
                <p>Select a system.</p>
              )}
            </div>
          </div>
          {dirty && <p role="status">Unsaved system changes.</p>}
          <div className="settings-actions">
            <button className="primary" disabled={!dirty} onClick={save}>
              Save systems
            </button>
            <button className="secondary" disabled={!dirty} onClick={discard}>
              Discard changes
            </button>
            <button className="secondary" onClick={requestReset}>
              Restore default systems…
            </button>
          </div>
          {confirmReset && (
            <div className="settings-line">
              <p>
                Replace all custom system definitions with bundled defaults? ROM files and library records are
                not deleted.
              </p>
              <button className="secondary" onClick={cancelReset}>
                Cancel
              </button>
              <button className="primary" onClick={reset}>
                Restore systems
              </button>
            </div>
          )}
        </fieldset>
      )}
    </section>
  );
}

function SystemFields({
  system,
  update
}: {
  system: SystemDefinition;
  update(value: SystemDefinition): void;
}) {
  const actions = useSystemFields(system, update);

  return (
    <div className="settings-grid">
      <label>
        Stable ID
        <input readOnly value={system.id} />
      </label>
      <label>
        Name
        <input value={system.name} onChange={actions.name} />
      </label>
      <label>
        Manufacturer
        <input value={system.manufacturer ?? ''} onChange={actions.manufacturer} />
      </label>
      <ListField label="ROM extensions" values={system.extensions} change={actions.extensions} />
      <label className="settings-check">
        <input
          type="checkbox"
          checked={system.autoSelectEntryPoint === true}
          onChange={(event) => update({ ...system, autoSelectEntryPoint: event.target.checked })}
        />
        Automatically select cartridge entry points
      </label>
      <p>
        Applies to future scans and enables single-cartridge DAT validation. Existing launch paths are
        unchanged.
      </p>
    </div>
  );
}

/** Keep punctuation while typing; parse only for the catalogue value. */
function ListField({
  label,
  values,
  change
}: {
  label: string;
  values: readonly string[];
  change(values: string[]): void;
}) {
  const { text, onChange } = useSystemListField(values, change);

  return (
    <label>
      {label} (comma separated)
      <input value={text} onChange={onChange} />
    </label>
  );
}
