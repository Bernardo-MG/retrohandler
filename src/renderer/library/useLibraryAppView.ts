import { useEffect, useMemo, useRef, useState } from 'react';
import type { SettingsSnapshot } from '../../contracts/settings/settings';
import { useLibraryApp } from './useLibraryApp';
import type { MouseEvent } from 'react';

export function useLibraryAppView(initial: SettingsSnapshot) {
  const [bulk, setBulk] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [browseId, setBrowseId] = useState<number | null>(null);
  const [browseFromLibrary, setBrowseFromLibrary] = useState(false);
  const [workspace, setWorkspace] = useState<'library' | 'dats'>('library');
  const m = useLibraryApp(initial);

  const { query, detail, busy } = m;
  const assignedCatalogues = useMemo(
    () => m.dats.filter((dat) => dat.systemId === m.appliedQuery.systemId),
    [m.dats, m.appliedQuery.systemId]
  );
  const modalOpener = useRef<HTMLButtonElement | null>(null);
  const releaseOpener = useRef<HTMLButtonElement | null>(null);
  const releaseId = detail?.romId;
  const systemName = m.systems.find((system) => system.id === m.appliedQuery.systemId)?.name;
  const releaseCount = m.systemCounts
    .filter((system) => !m.appliedQuery.systemId || system.systemId === m.appliedQuery.systemId)
    .reduce((count, system) => count + system.romCount, 0);

  useEffect(() => {
    if (m.panel === null && modalOpener.current) {
      modalOpener.current.focus();
      modalOpener.current = null;
    }
  }, [m.panel]);

  useEffect(() => {
    if (!busy && !releaseId && releaseOpener.current) {
      releaseOpener.current.focus();
      releaseOpener.current = null;
    }
  }, [busy, releaseId]);

  useEffect(() => {
    if (busy || m.panel !== null || workspace !== 'library' || scanOpen) {
      return;
    }
    const applied = m.appliedQuery;
    if (
      query.search === applied.search &&
      query.status === applied.status &&
      query.sort === applied.sort &&
      query.descending === applied.descending
    ) {
      return;
    }
    const timer = setTimeout(() => {
      void m.search();
    }, 350);
    return () => clearTimeout(timer);
  }, [busy, m.panel, workspace, scanOpen, query, m.appliedQuery, m.search]);

  function selectAllSystems() {
    void m.selectSystem(null);
  }

  function selectSystem(id: string) {
    void m.selectSystem(id);
  }

  function navigate(next: 'library' | 'dats' | 'configuration', opener: HTMLButtonElement) {
    if (next === 'configuration') {
      modalOpener.current = opener;
      m.setPanel('settings');
    } else {
      setBrowseId(null);
      setBrowseFromLibrary(false);
      setWorkspace(next);
    }
  }

  function browseAssigned(id: number) {
    setBrowseId(id);
    setBrowseFromLibrary(true);
    setWorkspace('dats');
  }

  function openExport(event: MouseEvent<HTMLButtonElement>) {
    modalOpener.current = event.currentTarget;
    m.setPanel('export');
  }

  function openRelease(event: MouseEvent<HTMLButtonElement>, id: string) {
    releaseOpener.current = event.currentTarget;
    m.open(id);
  }

  function browseDat(id: number | null) {
    setBrowseFromLibrary(false);
    setBrowseId(id);
  }

  function backFromDat() {
    setBrowseId(null);
    if (browseFromLibrary) {
      setWorkspace('library');
    }
  }

  function openDatRom(id: string) {
    setWorkspace('library');
    m.open(id);
  }

  function scan(systemId: string) {
    setScanOpen(false);
    m.scan(systemId);
  }
  function identify() {
    if (m.appliedQuery.systemId) {
      m.inspectSystem(m.appliedQuery.systemId);
    }
  }

  return {
    bulk,
    setBulk,
    scanOpen,
    setScanOpen,
    browseId,
    workspace,
    m,
    query,
    detail,
    busy,
    assignedCatalogues,
    systemName,
    releaseCount,
    releaseId,
    selectAllSystems,
    selectSystem,
    navigate,
    browseAssigned,
    openExport,
    openRelease,
    browseDat,
    backFromDat,
    openDatRom,
    scan,
    identify
  };
}
