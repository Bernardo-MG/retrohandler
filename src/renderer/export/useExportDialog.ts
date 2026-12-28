import type { SyntheticEvent } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { ExportViewModel } from './useExport';
export function useExportDialog({ busy, onClose }: ExportViewModel) {
  const dialog = useModalDialog();
  function cancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (!busy) {
      onClose();
    }
  }
  return { dialog, cancel };
}
