import { useEffect, useRef, useState } from 'react';
import type { useLibraryApp } from './useLibraryApp';

export function useRomDetailViewView(m: ReturnType<typeof useLibraryApp>) {
  const { detail, busy } = m;
  const [tab, setTab] = useState<'overview' | 'files' | 'identification' | 'artwork'>('overview');
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLLegendElement>(null);
  const releaseId = detail?.romId;
  const focusedRelease = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!releaseId) {
      focusedRelease.current = undefined;
    } else if (!busy && focusedRelease.current !== releaseId) {
      heading.current?.focus();
      focusedRelease.current = releaseId;
    }
  }, [releaseId, busy]);

  return { detail, busy, tab, setTab, editing, setEditing, heading };
}
