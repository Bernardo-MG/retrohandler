import type { Identification } from '../../domain/services/identification-result';
import type {
  LibraryQuery,
  LibraryRecord,
  LibraryPage,
  LibraryStatistics,
  GameGroup
} from '../../contracts/library/library-browse';
import type { RomFileDetails } from '../../contracts/library/rom-file-details';

export interface LibraryReader {
  statistics(): LibraryStatistics;
  listGames(): GameGroup[];
  findGame(id: number): GameGroup | null;
  queryLibrary(query: LibraryQuery): LibraryPage<LibraryRecord>;
  /** Return all matching IDs in the requested order, before pagination. */
  matchingRomIds(query: LibraryQuery): string[];
  findEntry(romId: string): LibraryRecord | null;
}

export interface RomIdentificationEvaluator {
  evaluateRoms(ids: readonly string[], signal?: AbortSignal): Promise<Identification[]>;
}

export interface RomFileReader {
  fileDetails(romId: string): RomFileDetails[];
}
