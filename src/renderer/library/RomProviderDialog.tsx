import type { SyntheticEvent } from 'react';
import { useRomProviderDialog } from './useRomProviderDialog';
import type { RomProviderProps } from './RomProviderController';
import './metadata-search.css';
import { InspectorIcon } from './InspectorIcon';
import { RomProviderPanel } from './RomProviderPanel';

export function RomProviderDialog({
  onClose,
  onCancel,
  ...props
}: RomProviderProps & {
  onClose(): void;
  onCancel(event: SyntheticEvent<HTMLDialogElement>): void;
}) {
  const { dialog, applying, error, busy, apply, cancel } = useRomProviderDialog(props, onClose, onCancel);
  return (
    <dialog
      ref={dialog}
      className="scan-dialog metadata-search-dialog"
      aria-labelledby="metadata-search-heading"
      onCancel={cancel}
    >
      <div className="release-inspector-heading">
        <h2 id="metadata-search-heading">Search metadata</h2>
        <button disabled={busy} onClick={onClose} aria-label="Close metadata search">
          <InspectorIcon name="close" />
        </button>
      </div>
      {applying && <p role="status">Applying metadata…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <RomProviderPanel {...props} busy={busy} onApply={apply} searchOnly onClose={onClose} />
    </dialog>
  );
}
