import { useState, type SyntheticEvent } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { RomProviderProps } from './RomProviderController';

export function useRomProviderDialog(
  props: RomProviderProps,
  onClose: () => void,
  onCancel: (event: SyntheticEvent<HTMLDialogElement>) => void
) {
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
  const cancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    if (!busy) {
      onCancel(event);
    }
  };
  return { dialog, applying, error, busy, apply, cancel };
}
