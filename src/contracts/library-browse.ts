import type { LibrarySort } from './library';
import type { IdentificationStatus, Completeness, CompletenessStatus } from './identification';

export interface GameGroup {
  id: number;
  title: string;
  romCount: number;
}

export interface LibraryQuery {
  search: string;
  systemId: string | null;
  /** Omit to include every ROM; null selects only ungrouped ROMs. */
  gameId?: number | null;
  genre?: string | null;
  region?: string | null;
  language?: string | null;
  sort: LibrarySort;
  descending: boolean;
  offset: number;
  limit: number;
}

export interface LibraryBrowseQuery extends LibraryQuery {
  identification?: IdentificationStatus | null;
  completeness?: CompletenessStatus | null;
}

/** Serializable release summary used by scanning, relocation and library browsing. */
export interface RomSummary {
  id: string;
  gameId: number | null;
  systemId: string;
  title: string;
  version: string | null;
  path: string;
  entryName: string;
}

/** One row per logical ROM, regardless of its physical file or archive content count. */
export interface LibraryRecord extends RomSummary {
  gameTitle: string | null;
  fileCount: number;
  bytes: number;
  releaseDate: string | null;
  boxartFilename: string | null;
}

export interface LibraryEntry extends LibraryRecord {
  identificationStatus: IdentificationStatus;
  completeness: Completeness | null;
}

export interface LibraryPage<T> {
  items: T[];
  total: number;
}

export interface LibraryCounts {
  romCount: number;
  groupedRomCount: number;
  gameCount: number;
  fileCount: number;
  bytes: number;
}

export interface LibrarySystemCounts extends LibraryCounts {
  systemId: string;
}

export interface LibraryStatistics {
  total: LibraryCounts;
  systems: LibrarySystemCounts[];
}
