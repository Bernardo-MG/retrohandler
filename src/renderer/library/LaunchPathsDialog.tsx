import type { useLibraryApp } from './useLibraryApp';
import { useLaunchPathsDialog } from './useLaunchPathsDialog';
import { InspectorIcon } from './InspectorIcon';

/** Edit only the selected launch paths, never the underlying files. */
export function LaunchPathsDialog({
  model,
  romId,
  onClose
}: {
  model: ReturnType<typeof useLibraryApp>;
  romId: string;
  onClose(): void;
}) {
  const {
    dialog,
    entries,
    disks,
    saving,
    failed,
    choosing,
    selectionError,
    choose,
    directory,
    changeEntry,
    changeDisk,
    addEntry,
    removeEntry,
    addDisk,
    removeDisk,
    onCancel,
    onSubmit
  } = useLaunchPathsDialog(model, romId, onClose);

  return (
    <dialog
      ref={dialog}
      className="scan-dialog metadata-edit-dialog launch-path-dialog"
      aria-labelledby="launch-path-heading"
      onCancel={onCancel}
    >
      <form onSubmit={onSubmit}>
        <div className="release-inspector-heading">
          <h2 id="launch-path-heading">Edit launch paths</h2>
          <button type="button" disabled={saving || choosing} onClick={onClose} aria-label="Close">
            <InspectorIcon name="close" />
          </button>
        </div>
        {directory && <p className="launch-path-directory">Directory: {directory}</p>}
        <p>
          Choose files or enter paths relative to the registered directory. For archive members, enter the
          path manually. Saving does not move or inspect files.
        </p>
        <fieldset disabled={saving || choosing || model.busy} className="launch-path-fields">
          <div className="inspector-section-heading">
            <h3>Entry points</h3>
            <div className="release-actions">
              <button type="button" onClick={() => void choose('entry')}>
                Choose files…
              </button>
              <button type="button" onClick={addEntry}>
                Add path
              </button>
            </div>
          </div>
          {!entries.length && <p>No entry points selected.</p>}
          {entries.map((entry, index) => (
            <div className="launch-path-entry" key={index}>
              <label>
                Relative path
                <input
                  required
                  maxLength={4096}
                  value={entry.relativePath}
                  onChange={(event) => changeEntry(index, { relativePath: event.target.value })}
                />
              </label>
              <label>
                Label
                <input
                  maxLength={1024}
                  value={entry.label ?? ''}
                  onChange={(event) => changeEntry(index, { label: event.target.value || null })}
                />
              </label>
              <button
                type="button"
                aria-label={`Remove entry point ${index + 1}`}
                onClick={() => removeEntry(index)}
              >
                <InspectorIcon name="close" />
              </button>
            </div>
          ))}
          <div className="inspector-section-heading">
            <h3>Disks</h3>
            <div className="release-actions">
              <button type="button" onClick={() => void choose('disk')}>
                Choose disks…
              </button>
              <button type="button" onClick={addDisk}>
                Add path
              </button>
            </div>
          </div>
          <p>
            Leave order blank to exclude a disk from the launch sequence. Orders must be unique positive
            integers.
          </p>
          {!disks.length && <p>No disks selected.</p>}
          {disks.map((disk, index) => (
            <div className="launch-path-disk" key={index}>
              <div className="launch-path-entry">
                <label>
                  Relative path
                  <input
                    required
                    maxLength={4096}
                    value={disk.relativePath}
                    onChange={(event) => changeDisk(index, { relativePath: event.target.value })}
                  />
                </label>
                <label>
                  Label
                  <input
                    maxLength={1024}
                    value={disk.label ?? ''}
                    onChange={(event) => changeDisk(index, { label: event.target.value || null })}
                  />
                </label>
                <button
                  type="button"
                  aria-label={`Remove disk ${index + 1}`}
                  onClick={() => removeDisk(index)}
                >
                  <InspectorIcon name="close" />
                </button>
              </div>
              <div className="launch-path-disk-fields">
                <label>
                  Number
                  <input
                    type="number"
                    min="1"
                    max={Number.MAX_SAFE_INTEGER}
                    step="1"
                    value={disk.number ?? ''}
                    onChange={(event) =>
                      changeDisk(index, {
                        number: event.target.value === '' ? null : event.target.valueAsNumber
                      })
                    }
                  />
                </label>
                <label>
                  Side
                  <input
                    maxLength={1024}
                    value={disk.side ?? ''}
                    onChange={(event) => changeDisk(index, { side: event.target.value || null })}
                  />
                </label>
                <label>
                  Order
                  <input
                    type="number"
                    min="1"
                    max={Number.MAX_SAFE_INTEGER}
                    step="1"
                    value={disk.order ?? ''}
                    onChange={(event) =>
                      changeDisk(index, {
                        order: event.target.value === '' ? null : event.target.valueAsNumber
                      })
                    }
                  />
                </label>
              </div>
            </div>
          ))}
          <p>Changing selected paths clears recorded DAT validations for this release.</p>
          {selectionError && (
            <p className="error" role="alert">
              {selectionError}
            </p>
          )}
          {failed && (
            <p className="error" role="alert">
              {model.error || 'Unable to save launch paths.'} Your changes have been retained.
            </p>
          )}
          <div className="scan-dialog-actions">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary">
              Save launch paths
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
