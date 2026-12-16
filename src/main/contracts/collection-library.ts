import type { CollectionRom } from './collection';
import type {
  CollectionIdentification,
  CollectionIdentificationStatus,
  Completeness,
  CompletenessStatus
} from './collection-identification';

export interface GameGroup {
  id: number;
  title: string;
  romCount: number;
}

export interface CollectionLibraryQuery {
  search: string;
  systemId: string | null;
  /** Omit to include every ROM; null selects only ungrouped ROMs. */
  gameId?: number | null;
  genre?: string | null;
  region?: string | null;
  language?: string | null;
  sort: 'title' | 'system' | 'bytes';
  descending: boolean;
  offset: number;
  limit: number;
}

export interface CollectionBrowseQuery extends CollectionLibraryQuery {
  identification?: CollectionIdentificationStatus | null;
  completeness?: CompletenessStatus | null;
}

/** One row per logical ROM, regardless of its physical file or archive content count. */
export interface CollectionLibraryRecord extends CollectionRom {
  gameTitle: string | null;
  fileCount: number;
  bytes: number;
  releaseDate: string | null;
  boxartFilename: string | null;
}

export interface CollectionLibraryEntry extends CollectionLibraryRecord {
  identificationStatus: CollectionIdentificationStatus;
  completeness: Completeness | null;
}

export interface CollectionLibraryPage<T> {
  items: T[];
  total: number;
}

export interface CollectionCounts {
  romCount: number;
  groupedRomCount: number;
  gameCount: number;
  fileCount: number;
  bytes: number;
}

export interface CollectionSystemCounts extends CollectionCounts {
  systemId: string;
}

export interface CollectionLibraryStatistics {
  total: CollectionCounts;
  systems: CollectionSystemCounts[];
}

export interface CollectionLibraryReader {
  queryLibrary(query: CollectionLibraryQuery): CollectionLibraryPage<CollectionLibraryRecord>;
  /** Return all matching IDs in the requested order, before pagination. */
  matchingRomIds(query: CollectionLibraryQuery): string[];
  findEntry(romId: string): CollectionLibraryRecord | null;
}

export interface CollectionIdentificationReader {
  evaluateRom(romId: string, signal?: AbortSignal): Promise<CollectionIdentification>;
}
