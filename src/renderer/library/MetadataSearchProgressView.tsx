import type { MetadataSearchProgress } from '../../contracts/plugins/metadata';
import { formatSize } from '../utils/format-size';
import { InspectorIcon } from './InspectorIcon';

export function MetadataSearchProgressView({
  progress,
  onCancel
}: {
  progress: MetadataSearchProgress | null;
  onCancel: () => void;
}) {
  const message = progress?.message ?? 'Preparing metadata search…';
  const total = progress?.total ?? null;
  const processed = progress?.processed ?? 0;
  const known = total !== null && total > 0;
  const percent = known ? Math.min(100, Math.max(0, Math.floor((processed / total) * 100))) : null;
  const format = (value: number) => (progress?.unit === 'bytes' ? formatSize(value) : value.toLocaleString());
  const unit = progress?.unit === 'records' ? ' records' : '';
  return (
    <div className="metadata-operation">
      <div className="metadata-operation-card">
        <span className="metadata-operation-icon">
          <InspectorIcon
            name={
              progress?.unit === 'bytes'
                ? 'download'
                : progress?.unit === 'records'
                  ? 'identification'
                  : 'search'
            }
            size={24}
          />
        </span>
        <div className="metadata-operation-body">
          <strong role="status">{message}</strong>
          <progress
            aria-label={message}
            value={known ? Math.min(processed, total) : undefined}
            max={known ? total : 1}
          />
          {progress?.unit && (
            <div className="metadata-operation-details">
              <span>
                {format(processed)}
                {known ? ` of ${format(total)}` : ''}
                {unit}
              </span>
              {percent !== null && <span>{percent}%</span>}
            </div>
          )}
        </div>
      </div>
      <button type="button" onClick={onCancel}>
        Cancel search
      </button>
    </div>
  );
}
