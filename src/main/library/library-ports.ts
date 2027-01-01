import type { ValidationStatus } from '../../contracts/rom-validation';
import type {
  LibraryQuery,
  LibraryRecord,
  LibraryPage,
  LibraryStatistics,
  GameGroup
} from '../../contracts/library/library-browse';

export interface LibraryReader {
  statistics(): LibraryStatistics;
  listGames(): GameGroup[];
  findGame(id: number): GameGroup | null;
  queryLibrary(query: LibraryQuery): LibraryPage<LibraryRecord>;
  /** Return all matching IDs in the requested order, before pagination. */
  matchingRomIds(query: LibraryQuery): string[];
  findEntry(romId: string): LibraryRecord | null;
}

export interface RomValidationStatusReader {
  statusesForRoms(ids: readonly string[], signal?: AbortSignal): Promise<ValidationStatus[]>;
}
