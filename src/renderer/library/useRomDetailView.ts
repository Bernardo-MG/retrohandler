import { useEffect, useRef, useState } from 'react';
import type { ArtworkType } from '../../contracts/metadata/rom-metadata';
import type { SyntheticEvent } from 'react';
import { releaseStatus } from '../../contracts/library/library-browse';
import type { useLibraryApp } from './useLibraryApp';

export function useRomDetailView(m: ReturnType<typeof useLibraryApp>) {
  const { detail, busy } = m;
  const [tab, setTab] = useState<'overview' | 'files' | 'identification' | 'artwork'>('overview');
  const [editing, setEditing] = useState(false);
  const [launchEditing, setLaunchEditing] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [artworkSearch, setArtworkSearch] = useState<ArtworkType | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const cover = m.artworks.find((artwork) => artwork.type === 'boxart');
  const status = m.identity ? releaseStatus(m.identity.status, m.identity.completeness ?? null) : 'unknown';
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

  function closeSearch() {
    setSearchOpen(false);
  }

  function cancelSearch(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    closeSearch();
  }

  function openArtworkSearch(type: ArtworkType) {
    setArtworkSearch(type);
    m.findArtwork(type);
  }

  function closeArtworkSearch() {
    setArtworkSearch(null);
  }

  function cancelArtworkSearch(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    closeArtworkSearch();
  }

  return {
    artworkSearch,
    openArtworkSearch,
    closeArtworkSearch,
    cancelArtworkSearch,
    detail,
    busy,
    tab,
    setTab,
    editing,
    setEditing,
    launchEditing,
    setLaunchEditing,
    heading,
    cover,
    status,
    searchOpen,
    setSearchOpen,
    closeSearch,
    cancelSearch
  };
}
