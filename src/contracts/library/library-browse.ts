import type { RomData } from '../../domain/model/rom';
import type { LibrarySort } from './library';
import type { IdentificationStatus, Completeness, CompletenessStatus } from '../identification';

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

export const RELEASE_STATUSES = ['complete', 'partial', 'missing', 'ambiguous', 'unknown'] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export function releaseStatus(
  identification: IdentificationStatus,
  completeness: Completeness | null
): ReleaseStatus {
  if (identification === 'ambiguous') {
    return 'ambiguous';
  }
  if (identification === 'verified' || identification === 'probable') {
    return completeness?.status ?? 'unknown';
  }
  return 'unknown';
}

export interface LibraryBrowseQuery extends LibraryQuery {
  status?: ReleaseStatus | null;
  identification?: IdentificationStatus | null;
  completeness?: CompletenessStatus | null;
}

/** One row per logical ROM, regardless of its physical file or archive content count. */
export interface LibraryRecord extends RomData {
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
