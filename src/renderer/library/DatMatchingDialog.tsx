import type { DatMatchingProgress } from '../../contracts/rom-validation';
import { useModalDialog } from '../hooks/useModalDialog';
import { InspectorIcon } from './InspectorIcon';

export function DatMatchingDialog({
  name,
  progress,
  phase,
  message,
  onCancel
}: {
  name: string;
  progress: DatMatchingProgress | null;
  phase: 'matching' | 'cancelling' | 'refreshing';
  message: string;
  onCancel: () => void;
}) {
  const dialog = useModalDialog();
  const counts = [
    ['Verified', progress?.verified ?? 0],
    ['Ambiguous', progress?.ambiguous ?? 0],
    ['No match', progress?.noMatch ?? 0],
    ['Skipped', progress?.skipped ?? 0],
    ['Errors', progress?.errors ?? 0]
  ] as const;
  const processed = counts.reduce((sum, [, count]) => sum + count, 0);
  const total = progress?.total ?? 0;
  const known = progress !== null && phase !== 'refreshing';
  const status =
    phase === 'refreshing'
      ? message || 'Refreshing library…'
      : phase === 'cancelling'
        ? 'Cancelling matching…'
        : progress
          ? 'Matching registered releases…'
          : 'Preparing DAT matching…';
  return (
    <dialog
      ref={dialog}
      className="scan-dialog dat-matching-dialog"
      aria-labelledby="dat-matching-heading"
      onCancel={(event) => event.preventDefault()}
    >
      <header className="dat-matching-heading">
        <span className="operation-icon">
          <InspectorIcon name="identification" size={24} />
        </span>
        <div>
          <h2 id="dat-matching-heading">Match releases</h2>
          <p>{name}</p>
        </div>
      </header>
      <div className="operation-body">
        <strong role="status">{status}</strong>
        <progress aria-label={status} value={known ? (total ? processed : 1) : undefined} max={total || 1} />
        {progress && (
          <div className="operation-details">
            <span>
              {processed.toLocaleString()} / {total.toLocaleString()} releases processed
            </span>
            <span>{total ? Math.floor((processed / total) * 100) : 100}%</span>
          </div>
        )}
      </div>
      <dl className="dat-matching-counts">
        {counts.map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{count.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      <div className="scan-dialog-actions">
        <button type="button" className="secondary" disabled={phase !== 'matching'} onClick={onCancel}>
          {phase === 'cancelling' ? 'Cancelling…' : 'Cancel'}
        </button>
      </div>
    </dialog>
  );
}
