import { useState } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';

interface ScanDialogProps {
  readonly initialSystemId: string | null;
  readonly systems: readonly { id: string; name: string }[];
  onClose(): void;
  onScan(systemId: string): void;
}

export function ScanDialog({ initialSystemId, systems, onClose, onScan }: ScanDialogProps) {
  const [systemId, setSystemId] = useState(initialSystemId ?? '');
  const dialog = useModalDialog();
  const canScan = systems.some((system) => system.id === systemId);

  return (
    <dialog
      ref={dialog}
      className="scan-dialog"
      aria-labelledby="scan-heading"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canScan) {
            onScan(systemId);
          }
        }}
      >
        <h2 id="scan-heading">Scan games</h2>
        <p>Choose the system for the games you want to register, then select their folder.</p>
        <label>
          System
          <select value={systemId} onChange={(event) => setSystemId(event.target.value)} required>
            <option value="">Select system</option>
            {systems.map((system) => (
              <option key={system.id} value={system.id}>
                {system.name}
              </option>
            ))}
          </select>
        </label>
        <div className="scan-dialog-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={!canScan}>
            Choose folder…
          </button>
        </div>
      </form>
    </dialog>
  );
}
