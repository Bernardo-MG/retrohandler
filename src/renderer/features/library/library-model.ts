import type {
  RomSourceInfo,
  LibraryEntry,
  LibraryPage,
  LibraryPreferences,
  LibraryQuery,
  SystemCount
} from '../../../shared';

export const PAGE_SIZE = 100;
export const EMPTY_PAGE: LibraryPage = { items: [], total: 0 };

export function systemPreferences(
  current: LibraryPreferences,
  systemId: string | null
): LibraryPreferences {
  return { ...current, systemId, search: '', identification: null };
}

export function samePreferences(left: LibraryPreferences, right: LibraryPreferences): boolean {
  return (
    left.search === right.search &&
    left.systemId === right.systemId &&
    left.sort === right.sort &&
    left.descending === right.descending &&
    left.identification === right.identification &&
    left.view === right.view
  );
}

export function libraryQuery(
  preferences: Pick<LibraryPreferences, 'systemId' | 'sort' | 'descending' | 'identification'>,
  search: string,
  offset: number
): LibraryQuery {
  return {
    identification: preferences.identification,
    search,
    systemId: preferences.systemId,
    sort: preferences.sort,
    descending: preferences.descending,
    offset,
    limit: PAGE_SIZE
  };
}

export function libraryStatistics(
  romSources: RomSourceInfo[],
  systems: SystemCount[],
  systemId: string | null
) {
  const totalGames = systems.reduce((sum, row) => sum + row.count, 0);
  return {
    selectedCount: systemId === null ? totalGames : (systems.find((row) => row.systemId === systemId)?.count ?? 0),
    systemCount: systems.length,
    directoryCount: romSources.filter((source) => systemId === null || source.systemId === systemId).length
  };
}

export function latestDetails(page: LibraryPage, details: LibraryEntry | null): LibraryEntry | null {
  if (!details) {
    return null;
  }
  return page.items.find((item) => item.id === details.id) ?? details;
}

export function pagination(total: number, offset: number, limit: number, loading: boolean) {
  const end = Math.min(offset + limit, total);
  return {
    range: total ? `${offset + 1}–${end}` : '0',
    previousOffset: Math.max(0, offset - limit),
    nextOffset: offset + limit,
    previousDisabled: loading || offset === 0,
    nextDisabled: loading || end >= total
  };
}
