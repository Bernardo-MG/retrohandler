import { useState, type SyntheticEvent } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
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
  const dialog = useModalDialog();
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const busy = applying || props.busy;

  const apply: RomProviderProps['onApply'] = async (provider, candidate, fields) => {
    if (busy) {
      return;
    }
    setApplying(true);
    setError('');
    try {
      const success = await props.onApply(provider, candidate, fields);
      if (success) {
        onClose();
      } else {
        setError('Unable to apply metadata. Your selection has been retained.');
      }
      return success;
    } catch (reason) {
      setError(String(reason));
    } finally {
      setApplying(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="scan-dialog metadata-search-dialog"
      aria-labelledby="metadata-search-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          onCancel(event);
        }
      }}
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
