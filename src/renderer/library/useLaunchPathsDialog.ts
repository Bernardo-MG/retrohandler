import { useState, type FormEvent, type SyntheticEvent } from 'react';
import type { RomEntryPointData } from '../../domain/model/rom-entry-point';
import type { RomDiskData } from '../../domain/model/rom-disk';
import { useModalDialog } from '../hooks/useModalDialog';

type Entry = Omit<RomEntryPointData, 'id' | 'romId'>;
type Disk = Omit<RomDiskData, 'id' | 'romId'>;

export interface LaunchPathsProps {
  entryPoints: readonly RomEntryPointData[];
  disks: readonly RomDiskData[];
  directory?: string;
  busy: boolean;
  error: string;
  choosePaths(): Promise<string[]>;
  savePaths(entries: readonly Entry[], disks: readonly Disk[]): Promise<boolean | undefined>;
  onClose(): void;
}

export function useLaunchPathsDialog({
  entryPoints,
  disks: initialDisks,
  directory,
  choosePaths,
  savePaths,
  onClose
}: LaunchPathsProps) {
  const dialog = useModalDialog();
  const [entries, setEntries] = useState<Entry[]>(() =>
    entryPoints.map(({ relativePath, label }) => ({ relativePath, label }))
  );
  const [disks, setDisks] = useState<Disk[]>(() =>
    initialDisks.map(({ relativePath, label, number, side, order }) => ({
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
      const paths = await choosePaths();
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
      if (await savePaths(entries, disks)) {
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
