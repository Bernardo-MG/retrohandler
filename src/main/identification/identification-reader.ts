import type {
  DatDefinitionDetails,
  DatGameQuery,
  DatGameRecord,
  DatCoverage
} from '../../contracts/dat-browse';
import type { LibraryPage } from '../../contracts/library/library-browse';

export interface IdentificationReader {
  queryDatGames(query: DatGameQuery): LibraryPage<DatGameRecord>;
  getDatGame(id: number): DatDefinitionDetails | null;
  getDatCoverage(datId: number): DatCoverage;
  namesForGames(ids: readonly number[]): { id: number; name: string }[];
  definitionsForGames(ids: readonly number[]): DatDefinitionDetails[];
  definitionsForCatalogue(datId: number, search: string): DatDefinitionDetails[];
}
