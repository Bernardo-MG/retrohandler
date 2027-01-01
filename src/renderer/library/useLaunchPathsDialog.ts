import { useState, type FormEvent, type SyntheticEvent } from 'react';
import type { RomEntryPointData } from '../../domain/model/rom-entry-point';
import type { RomDiskData } from '../../domain/model/rom-disk';
import { useModalDialog } from '../hooks/useModalDialog';
import type { useLibraryApp } from './useLibraryApp';

type Entry = Omit<RomEntryPointData, 'id' | 'romId'>;
type Disk = Omit<RomDiskData, 'id' | 'romId'>;

export function useLaunchPathsDialog(
  model: ReturnType<typeof useLibraryApp>,
  romId: string,
  onClose: () => void
) {
  const dialog = useModalDialog();
  const [entries, setEntries] = useState<Entry[]>(() =>
    model.entryPoints.map(({ relativePath, label }) => ({ relativePath, label }))
  );
  const [disks, setDisks] = useState<Disk[]>(() =>
    model.disks.map(({ relativePath, label, number, side, order }) => ({
      relativePath,
      label,
      number,
      side,
      order
    }))
  );
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [selectionError, setSelectionError] = useState('');
  const directory = model.rows.find((row) => row.id === romId)?.path;
  const changeEntry = (index: number, patch: Partial<Entry>) =>
    setEntries((old) => old.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  const changeDisk = (index: number, patch: Partial<Disk>) =>
    setDisks((old) => old.map((disk, i) => (i === index ? { ...disk, ...patch } : disk)));
  const addEntry = () => setEntries((old) => [...old, { relativePath: '', label: null }]);
  const removeEntry = (index: number) => setEntries((old) => old.filter((_, i) => i !== index));
  const addDisk = () =>
    setDisks((old) => [
      ...old,
      {
        relativePath: '',
        label: null,
        number: null,
        side: null,
        order: Math.max(0, ...old.map((disk) => disk.order ?? 0)) + 1
      }
    ]);
  const removeDisk = (index: number) => setDisks((old) => old.filter((_, i) => i !== index));

  async function choose(kind: 'entry' | 'disk') {
    setChoosing(true);
    setSelectionError('');
    try {
      const paths = await model.chooseLaunchPaths(romId);
      if (kind === 'entry') {
        setEntries((old) => [
          ...old,
          ...paths
            .filter((relativePath) => !old.some((entry) => entry.relativePath === relativePath))
            .map((relativePath) => ({ relativePath, label: null }))
        ]);
      } else {
        setDisks((old) => {
          let order = Math.max(0, ...old.map((disk) => disk.order ?? 0));
          return [
            ...old,
            ...paths
              .filter((relativePath) => !old.some((disk) => disk.relativePath === relativePath))
              .map((relativePath) => ({
                relativePath,
                label: null,
                number: null,
                side: null,
                order: ++order
              }))
          ];
        });
      }
    } catch (reason) {
      setSelectionError(String(reason));
    } finally {
      setChoosing(false);
    }
  }

  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      if (await model.saveLaunchPaths(romId, entries, disks)) {
        onClose();
      } else {
        setFailed(true);
      }
    } finally {
      setSaving(false);
    }
  }

  function onCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (!saving && !choosing) {
      onClose();
    }
  }
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save();
  }
  return {
    dialog,
    entries,
    disks,
    saving,
    failed,
    choosing,
    selectionError,
    choose,
    directory,
    changeEntry,
    changeDisk,
    addEntry,
    removeEntry,
    addDisk,
    removeDisk,
    onCancel,
    onSubmit
  };
}
