import React, { useEffect, useState } from 'react';
import type { SystemCatalogueDefinition, SystemDefinition } from '../../../main/systems/system-definition';
import { desktopApi } from '../../api/desktop-api';
import { newSystem, parseList, replaceSystem } from './system-management-model';

/** Catalogue changes are saved separately from application preferences. */
export function SystemManagement() {
  const [saved, setSaved] = useState<SystemCatalogueDefinition | null>(null);
  const [draft, setDraft] = useState<SystemCatalogueDefinition | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    void desktopApi()
      .getSystemConfiguration()
      .then((snapshot) => {
        if (active) {
          setSaved(snapshot.catalogue);
          setDraft(snapshot.catalogue);
          setSelected(snapshot.catalogue.systems[0]?.id ?? '');
          setWarning(snapshot.warning);
        }
      })
      .catch((failure: unknown) => {
        if (active) {
          setError(String(failure));
        }
      });
    return () => {
      active = false;
    };
  }, []);
  const system = draft?.systems.find((entry) => entry.id === selected);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  function update(value: SystemDefinition) {
    setDraft((current) => current && replaceSystem(current, value));
    setNotice('');
  }
  async function commit(reset: boolean) {
    if (!draft || busy) {
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const snapshot = reset
        ? await desktopApi().resetSystemConfiguration()
        : await desktopApi().saveSystemConfiguration(draft);
      setSaved(snapshot.catalogue);
      setDraft(snapshot.catalogue);
      setSelected(
        snapshot.catalogue.systems.some((entry) => entry.id === selected)
          ? selected
          : (snapshot.catalogue.systems[0]?.id ?? '')
      );
      setWarning(snapshot.warning);
      setConfirmReset(false);
      setNotice(reset ? 'Default systems restored.' : 'System configuration saved.');
    } catch (failure) {
      setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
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
              <select value={selected} onChange={(event) => setSelected(event.target.value)}>
                {!draft.systems.length && <option value="">No systems</option>}
                {draft.systems.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} ({entry.id})
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary"
              onClick={() => {
                const entry = newSystem(draft);
                setDraft({ ...draft, systems: [...draft.systems, entry] });
                setSelected(entry.id);
              }}
            >
              Add system
            </button>
          </div>
          {system && <SystemFields key={system.id} system={system} update={update} />}
          {dirty && <p role="status">Unsaved system changes.</p>}
          <div className="settings-actions">
            <button className="primary" disabled={!dirty} onClick={() => void commit(false)}>
              Save systems
            </button>
            <button
              className="secondary"
              disabled={!dirty}
              onClick={() => {
                setDraft(saved);
                setSelected(
                  saved?.systems.find((entry) => entry.id === selected)?.id ?? saved?.systems[0]?.id ?? ''
                );
                setError('');
              }}
            >
              Discard changes
            </button>
            <button className="secondary" onClick={() => setConfirmReset(true)}>
              Restore default systems…
            </button>
          </div>
          {confirmReset && (
            <div className="settings-line">
              <p>
                Replace all custom system definitions and mappings with bundled defaults? ROM files and
                library records are not deleted.
              </p>
              <button className="secondary" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button className="primary" onClick={() => void commit(true)}>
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
  function mapping(plugin: string, key: string, value: string | readonly string[]) {
    const settings = { ...system.plugins[plugin] };
    if (value.length) {
      settings[key] = value;
    } else {
      delete settings[key];
    }
    update({ ...system, plugins: { ...system.plugins, [plugin]: settings } });
  }
  return (
    <div className="settings-grid">
      <label>
        Stable ID
        <input readOnly value={system.id} />
      </label>
      <label>
        Name
        <input value={system.name} onChange={(event) => update({ ...system, name: event.target.value })} />
      </label>
      <label>
        Manufacturer
        <input
          value={system.manufacturer ?? ''}
          onChange={(event) => update({ ...system, manufacturer: event.target.value || null })}
        />
      </label>
      <ListField
        label="ROM extensions"
        values={system.extensions}
        change={(extensions) => update({ ...system, extensions })}
      />
      <label>
        RetroPie folder
        <input
          value={String(system.plugins.retropie?.folder ?? '')}
          onChange={(event) => mapping('retropie', 'folder', event.target.value)}
        />
      </label>
      <label>
        Libretro platform
        <input
          value={String(system.plugins.libretro?.platform ?? '')}
          onChange={(event) => mapping('libretro', 'platform', event.target.value)}
        />
      </label>
      <ListField
        label="LaunchBox platforms"
        values={Array.isArray(system.plugins.launchbox?.platforms) ? system.plugins.launchbox.platforms : []}
        change={(values) => mapping('launchbox', 'platforms', values)}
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
  const [text, setText] = useState(values.join(', '));
  useEffect(() => {
    setText((current) =>
      JSON.stringify(parseList(current)) === JSON.stringify(values) ? current : values.join(', ')
    );
  }, [values]);
  return (
    <label>
      {label} (comma separated)
      <input
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          change(parseList(event.target.value));
        }}
      />
    </label>
  );
}
