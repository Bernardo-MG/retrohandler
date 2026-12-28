import { useState } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
export interface ScanDialogProps {
  readonly initialSystemId: string | null;
  readonly systems: readonly { id: string; name: string }[];
  onClose(): void;
  onScan(systemId: string): void;
}

import type { SyntheticEvent, FormEvent } from 'react';

export function useScanDialogView(props: ScanDialogProps) {
  const { initialSystemId, systems, onClose, onScan } = props;
  const [systemId, setSystemId] = useState(initialSystemId ?? '');
  const dialog = useModalDialog();
  const canScan = systems.some((system) => system.id === systemId);

  function cancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    onClose();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canScan) {
      onScan(systemId);
    }
  }
  return { systemId, setSystemId, dialog, canScan, cancel, submit };
}
