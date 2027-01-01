import type { DatDefinitionDetails } from '../../contracts/dat-browse';

import type { DatGameQuery, DatGameRecord, DatGameDetails, DatCoverage } from '../../contracts/dat-browse';
import type { LibraryPage } from '../../contracts/library/library-browse';

export interface IdentificationReader {
  queryDatGames(query: DatGameQuery): LibraryPage<DatGameRecord>;
  getDatGame(id: number): DatGameDetails | null;
  getDatCoverage(datId: number): DatCoverage;
  namesForGames(ids: readonly number[]): { id: number; name: string }[];
  definitionsForGames(ids: readonly number[]): DatDefinitionDetails[];
  definitionsForCatalogue(datId: number, search: string): DatDefinitionDetails[];
}
