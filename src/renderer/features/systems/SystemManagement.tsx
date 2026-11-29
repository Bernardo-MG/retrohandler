import React from 'react';
import type { SystemDefinition } from '../../../shared';
import { useSystemManagement, useSystemFields, useSystemListField } from './useSystemManagement';

/** Catalogue changes are saved separately from application preferences. */
export function SystemManagement() {
  const {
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
    add,
    changeSystem,
    discard,
    requestReset,
    cancelReset,
    save,
    reset
  } = useSystemManagement();
  return (
    <section className="settings-section">
      <h3>Systems</h3>
      <p>
        Manage system recognition and integration mappings. Save these changes separately from application
        settings.
      </p>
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
          <div className="settings-line">
            <label>
              System
              <select value={selected} onChange={select}>
                {!draft.systems.length && <option value="">No systems</option>}
                {draft.systems.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} ({entry.id})
                  </option>
                ))}
              </select>
            </label>
            <button className="secondary" onClick={add}>
              Add system
            </button>
          </div>
          {system && <SystemFields key={system.id} system={system} update={changeSystem} />}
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
                Replace all custom system definitions and mappings with bundled defaults? ROM files and
                library records are not deleted.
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
      <label>
        RetroPie folder
        <input value={String(system.plugins.retropie?.folder ?? '')} onChange={actions.retropie} />
      </label>
      <label>
        Libretro platform
        <input value={String(system.plugins.libretro?.platform ?? '')} onChange={actions.libretro} />
      </label>
      <ListField
        label="LaunchBox platforms"
        values={Array.isArray(system.plugins.launchbox?.platforms) ? system.plugins.launchbox.platforms : []}
        change={actions.launchbox}
      />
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
