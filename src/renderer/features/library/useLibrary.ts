import { useEffect } from 'react';
import type { LibraryPreferences } from '../../../shared';
import { desktopApi } from '../../api/desktop-api';
import { useControllerState } from '../../hooks/useControllerState';
import { LibraryController } from './LibraryController';
import { latestDetails, libraryStatistics, selectedSource } from './library-model';

export function useLibrary(initial: LibraryPreferences, reportError: (message: string) => void) {
  const [controller, state] = useControllerState(
    () => new LibraryController(desktopApi(), initial, reportError)
  );
  const {
    preferences,
    romSources,
    ready,
    page,
    systems,
    offset,
    loading,
    mutating,
    details,
    debouncedSearch,
    revision
  } = state;
  const { selected, search, systemId, sort, descending, identification } = preferences;

  useEffect(
    function loadInitialSources() {
      const request = new AbortController();
      void controller.loadInitialSources(request.signal);
      return () => request.abort();
    },
    [controller]
  );

  useEffect(
    function loadSystems() {
      if (!ready) {
        return;
      }
      const request = new AbortController();
      void controller.loadSystems(selected, revision, request.signal);
      return () => request.abort();
    },
    [controller, ready, selected, revision]
  );

  useEffect(
    function debounceSearch() {
      const timeout = setTimeout(() => controller.setDebouncedSearch(search), 200);
      return () => clearTimeout(timeout);
    },
    [controller, search]
  );

  useEffect(
    function loadLibraryPage() {
      if (!ready) {
        return;
      }
      const request = new AbortController();
      void controller.loadPage(request.signal);
      return () => request.abort();
    },
    [controller, ready, selected, debouncedSearch, systemId, sort, descending, identification, offset, revision]
  );

  return {
    preferences,
    romSources,
    ready,
    page,
    systems,
    offset,
    loading,
    mutating,
    details: latestDetails(page, details),
    selectedInfo: selectedSource(romSources, selected),
    statistics: libraryStatistics(romSources, systems, selected),
    selectSource: controller.selectSource,
    filterSearch: controller.filterSearch,
    filterSystem: controller.filterSystem,
    filterSort: controller.filterSort,
    filterDescending: controller.filterDescending,
    filterIdentification: controller.filterIdentification,
    setView: controller.setView,
    applyPreferences: controller.applyPreferences,
    setOffset: controller.setOffset,
    setDetails: controller.setDetails,
    closeDetails: controller.closeDetails,
    refresh: controller.refresh,
    reloadSources: controller.reloadSources,
    rename: controller.rename,
    remove: controller.remove
  };
}

export type LibraryViewModel = ReturnType<typeof useLibrary>;
