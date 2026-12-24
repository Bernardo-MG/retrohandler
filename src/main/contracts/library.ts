import type { Identification } from '../../domain/model/identification';
import type { LibraryQuery, LibraryRecord, LibraryPage } from '../../contracts/library-browse';

export interface LibraryReader {
  queryLibrary(query: LibraryQuery): LibraryPage<LibraryRecord>;
  /** Return all matching IDs in the requested order, before pagination. */
  matchingRomIds(query: LibraryQuery): string[];
  findEntry(romId: string): LibraryRecord | null;
}

export interface IdentificationReader {
  evaluateRom(romId: string, signal?: AbortSignal): Promise<Identification>;
}
