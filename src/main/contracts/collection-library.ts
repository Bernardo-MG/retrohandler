import type { CollectionIdentification } from '../../contracts/collection-identification';
import type {
  CollectionLibraryQuery,
  CollectionLibraryRecord,
  CollectionLibraryPage
} from '../../contracts/collection-library';

export interface CollectionLibraryReader {
  queryLibrary(query: CollectionLibraryQuery): CollectionLibraryPage<CollectionLibraryRecord>;
  /** Return all matching IDs in the requested order, before pagination. */
  matchingRomIds(query: CollectionLibraryQuery): string[];
  findEntry(romId: string): CollectionLibraryRecord | null;
}

export interface CollectionIdentificationReader {
  evaluateRom(romId: string, signal?: AbortSignal): Promise<CollectionIdentification>;
}
