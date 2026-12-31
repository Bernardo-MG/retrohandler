import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ChangeEvent,
  type SyntheticEvent,
  type FormEvent
} from 'react';
import type { RomMetadataDetails, MetadataPatch } from '../../contracts/metadata/rom-metadata';
import { useModalDialog } from '../hooks/useModalDialog';
import type { useLibraryApp } from './useLibraryApp';

export function useMetadataValues(
  values: readonly string[],
  options: readonly { code: string; name: string }[] | undefined,
  onChange: (values: string[]) => void
) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expanded) {
      return;
    }
    const closeOutside = (event: PointerEvent | FocusEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setExpanded(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [expanded]);
  const add = (value: string) => {
    if (value && !values.includes(value)) {
      onChange([...values, value]);
    }
    setQuery('');
  };
  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (expanded && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setExpanded(false);
    }
  };
  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
    setExpanded(Boolean(options));
  };
  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!options) {
        add(query.trim());
      }
    }
  };
  const select = (code: string) => {
    add(code);
    setExpanded(false);
  };
  return { query, expanded, root, add, setExpanded, onRootKeyDown, onInputChange, onInputKeyDown, select };
}

export function useMetadataEditDialog(
  model: ReturnType<typeof useLibraryApp>,
  detail: RomMetadataDetails,
  onClose: () => void
) {
  const dialog = useModalDialog();
  const [draft, setDraft] = useState(detail);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = (patch: MetadataPatch) => setDraft((old) => ({ ...old, ...patch }));
  const cancel = () => {
    if (!saving) {
      onClose();
    }
  };
  async function save() {
    setSaving(true);
    setError('');
    const {
      title,
      version,
      releaseDate,
      maxPlayers,
      description,
      regions,
      languages,
      genres,
      developers,
      publishers
    } = draft;
    try {
      if (
        await model.saveMetadata({
          title,
          version,
          releaseDate,
          maxPlayers,
          description,
          regions,
          languages,
          genres,
          developers,
          publishers
        })
      ) {
        onClose();
      } else {
        setError('Unable to save metadata. Your changes have been retained.');
      }
    } finally {
      setSaving(false);
    }
  }
  const onCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    cancel();
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save();
  };
  return { dialog, draft, saving, error, change, cancel, onCancel, onSubmit };
}
