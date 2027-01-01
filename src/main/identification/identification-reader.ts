import type { DatGameComparisonInput } from '../../domain/model/dat-definition';

import type { DatGameQuery, DatGameRecord, DatGameDetails } from '../../contracts/dat-browse';
import type { LibraryPage } from '../../contracts/library/library-browse';

export interface IdentificationReader {
  queryDatGames(query: DatGameQuery): LibraryPage<Omit<DatGameRecord, 'recordedCoverage'>>;
  getDatGame(id: number): Omit<DatGameDetails, 'recordedCoverage'> | null;
  definitionsForGames(ids: readonly number[]): DatGameComparisonInput[];
  definitionsForCatalogue(datId: number, search: string): DatGameComparisonInput[];
  findDefinitionForRom(id: number, romId: string): DatGameComparisonInput | null;
}
