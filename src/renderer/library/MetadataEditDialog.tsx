import type { RomMetadataDetails } from '../../contracts/metadata/rom-metadata';
import { useMetadataEditDialog, useMetadataValues } from './useMetadataEditDialog';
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
  const { query, expanded, root, add, setExpanded, onRootKeyDown, onInputChange, onInputKeyDown, select } =
    useMetadataValues(values, options, onChange);
  return (
    <div className="metadata-values" ref={root} onKeyDown={onRootKeyDown}>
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
          onChange={onInputChange}
          onKeyDown={onInputKeyDown}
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
                <button type="button" key={o.code} onClick={() => select(o.code)}>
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
  const { dialog, draft, saving, error, change, cancel, onCancel, onSubmit } = useMetadataEditDialog(
    model,
    detail,
    onClose
  );
  return (
    <dialog
      ref={dialog}
      className="scan-dialog metadata-edit-dialog"
      aria-labelledby="metadata-edit-heading"
      onCancel={onCancel}
    >
      <form onSubmit={onSubmit}>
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
