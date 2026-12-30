import { useEffect, useRef, useState } from 'react';
import type { RomMetadataDetails, MetadataPatch } from '../../contracts/metadata/rom-metadata';
import { useModalDialog } from '../hooks/useModalDialog';
import type { useLibraryApp } from './useLibraryApp';
import { InspectorIcon } from './InspectorIcon';

function Values({
  label,
  values,
  options,
  onChange
}: {
  label: string;
  values: readonly string[];
  options?: readonly { code: string; name: string }[];
  onChange(values: string[]): void;
}) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expanded) {
      return;
    }
    const closeOutside = (event: PointerEvent | FocusEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setExpanded(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [expanded]);
  const add = (value: string) => {
    if (value && !values.includes(value)) {
      onChange([...values, value]);
    }
    setQuery('');
  };
  return (
    <div
      className="metadata-values"
      ref={root}
      onKeyDown={(event) => {
        if (expanded && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          setExpanded(false);
        }
      }}
    >
      <span>{label}</span>
      <div className="metadata-chips">
        {values.map((value) => (
          <button
            type="button"
            key={value}
            aria-label={`Remove ${value}`}
            onClick={() => onChange(values.filter((v) => v !== value))}
          >
            {options?.find((o) => o.code === value)?.name ?? value} <InspectorIcon name="close" />
          </button>
        ))}
      </div>
      <div className="metadata-value-input">
        <input
          aria-label={label}
          placeholder={options ? `Search ${label.toLowerCase()}…` : 'Add name…'}
          value={query}
          onFocus={() => setExpanded(Boolean(options))}
          onChange={(e) => {
            setQuery(e.target.value);
            setExpanded(Boolean(options));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (!options) {
                add(query.trim());
              }
            }
          }}
        />
        <button
          type="button"
          aria-label={options ? `Toggle ${label}` : `Add ${label}`}
          onClick={() => (options ? setExpanded(!expanded) : add(query.trim()))}
        >
          {options ? '⌄' : '+'}
        </button>
        {options && expanded && (
          <div className="metadata-options">
            {options
              .filter((o) => o.name.toLowerCase().includes(query.toLowerCase()) && !values.includes(o.code))
              .map((o) => (
                <button
                  type="button"
                  key={o.code}
                  onClick={() => {
                    add(o.code);
                    setExpanded(false);
                  }}
                >
                  {o.name}
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function MetadataEditDialog({
  model,
  detail,
  onClose
}: {
  model: ReturnType<typeof useLibraryApp>;
  detail: RomMetadataDetails;
  onClose(): void;
}) {
  const dialog = useModalDialog();
  const [draft, setDraft] = useState(detail);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = (patch: MetadataPatch) => setDraft((old) => ({ ...old, ...patch }));
  const cancel = () => {
    if (!saving) {
      onClose();
    }
  };
  async function save() {
    setSaving(true);
    setError('');
    const {
      title,
      version,
      releaseDate,
      maxPlayers,
      description,
      regions,
      languages,
      genres,
      developers,
      publishers
    } = draft;
    try {
      if (
        await model.saveMetadata({
          title,
          version,
          releaseDate,
          maxPlayers,
          description,
          regions,
          languages,
          genres,
          developers,
          publishers
        })
      ) {
        onClose();
      } else {
        setError('Unable to save metadata. Your changes have been retained.');
      }
    } finally {
      setSaving(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="scan-dialog metadata-edit-dialog"
      aria-labelledby="metadata-edit-heading"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="release-inspector-heading">
          <h2 id="metadata-edit-heading">Edit metadata</h2>
          <button type="button" disabled={saving} onClick={cancel} aria-label="Close">
            <InspectorIcon name="close" />
          </button>
        </div>
        <fieldset className="metadata-edit-fields" disabled={saving || model.busy}>
          <label className="metadata-wide">
            Title
            <input required value={draft.title} onChange={(e) => change({ title: e.target.value })} />
          </label>
          <label>
            Version
            <input
              value={draft.version ?? ''}
              onChange={(e) => change({ version: e.target.value || null })}
            />
          </label>
          <label>
            Release date
            <input
              type="date"
              value={draft.releaseDate ?? ''}
              onChange={(e) => change({ releaseDate: e.target.value || null })}
            />
          </label>
          <label>
            Players
            <input
              type="number"
              min="1"
              value={draft.maxPlayers ?? ''}
              onChange={(e) => change({ maxPlayers: e.target.value ? Number(e.target.value) : null })}
            />
          </label>
          <div className="metadata-wide metadata-edit-lists">
            {(['regions', 'languages', 'genres', 'developers', 'publishers'] as const).map((field) => (
              <Values
                key={field}
                label={field[0].toUpperCase() + field.slice(1)}
                values={draft[field]}
                options={
                  field === 'developers' || field === 'publishers'
                    ? undefined
                    : (model.references?.[field] ?? [])
                }
                onChange={(values) => change({ [field]: values })}
              />
            ))}
          </div>
          <label className="metadata-wide">
            Description
            <textarea
              value={draft.description ?? ''}
              onChange={(e) => change({ description: e.target.value || null })}
            />
          </label>
        </fieldset>
        {error && <p role="alert">{model.error || error}</p>}
        <div className="metadata-edit-footer">
          <button type="button" disabled={saving} onClick={cancel}>
            Cancel
          </button>
          <button className="primary" disabled={saving || model.busy} type="submit">
            <InspectorIcon name="edit" /> {saving ? 'Saving…' : 'Save metadata'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
