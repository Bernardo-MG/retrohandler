import type { SyntheticEvent } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { RomProviderProps } from './RomProviderController';
import './metadata-search.css';
import { InspectorIcon } from './InspectorIcon';
import { RomProviderPanel } from './RomProviderPanel';

export function RomProviderDialog({ onClose, onCancel, ...props }: RomProviderProps & {
  onClose(): void;
  onCancel(event: SyntheticEvent<HTMLDialogElement>): void;
}) {
  const dialog = useModalDialog();
  return (
    <dialog ref={dialog} className="scan-dialog metadata-search-dialog" aria-labelledby="metadata-search-heading" onCancel={onCancel}>
      <div className="release-inspector-heading">
        <h2 id="metadata-search-heading">Search metadata</h2>
        <button onClick={onClose} aria-label="Close metadata search"><InspectorIcon name="close" /></button>
      </div>
      <RomProviderPanel {...props} searchOnly onClose={onClose} />
    </dialog>
  );
}
