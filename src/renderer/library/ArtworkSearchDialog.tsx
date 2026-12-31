import type { SyntheticEvent } from 'react';
import type { ArtworkType } from '../../contracts/metadata/rom-metadata';
import { useModalDialog } from '../hooks/useModalDialog';
import type { useLibraryApp } from './useLibraryApp';

export function ArtworkSearchDialog({
  model,
  type,
  label,
  onClose,
  onCancel
}: {
  model: ReturnType<typeof useLibraryApp>;
  type: ArtworkType;
  label: string;
  onClose(): void;
  onCancel(event: SyntheticEvent<HTMLDialogElement>): void;
}) {
  const dialog = useModalDialog();
  const candidates = model.candidates.filter((candidate) => candidate.type === type);
  return (
    <dialog
      ref={dialog}
      className="scan-dialog metadata-search-dialog"
      aria-labelledby="artwork-search-heading"
      onCancel={onCancel}
    >
      <div className="release-inspector-heading">
        <h2 id="artwork-search-heading">Search {label}</h2>
        <button onClick={onClose} aria-label="Close artwork search">
          ×
        </button>
      </div>
      {model.busy ? <p>Loading artwork…</p> : candidates.length === 0 && <p>No artwork results available.</p>}
      <div className="release-artwork">
        {!model.busy &&
          candidates.map((candidate) => (
            <button
              className="release-artwork-card"
              key={candidate.filename}
              onClick={() => model.assignArtwork(candidate)}
            >
              <img src={`retro-art://cover/${candidate.filename}`} alt="" />
              {candidate.title}
            </button>
          ))}
      </div>
    </dialog>
  );
}
