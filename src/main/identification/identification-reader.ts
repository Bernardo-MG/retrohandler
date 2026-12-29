import type { InspectionTarget } from '../../domain/repositories/rom';
import type { RomContentComparisonInput } from '../../domain/services/inspection-evidence';
import type { DatGameComparisonInput } from '../../domain/model/dat-definition';
import type { ContentMatch } from '../../domain/services/inspection-evidence';

import type { DatGameQuery, DatGameRecord, DatGameDetails } from '../../contracts/dat-browse';
import type { LibraryPage } from '../../contracts/library/library-browse';

export interface IdentificationReader {
  queryDatGames(query: DatGameQuery): LibraryPage<Omit<DatGameRecord, 'recordedCoverage'>>;
  getDatGame(id: number): Omit<DatGameDetails, 'recordedCoverage'> | null;
  descriptorEvidence(romId: string): boolean | null;
  targetsForRoms(ids: readonly string[]): InspectionTarget[];
  contentsForRoms(ids: readonly string[]): RomContentComparisonInput[];
  matchesForRoms(ids: readonly string[]): ContentMatch[];
  definitionsForGames(ids: readonly number[]): DatGameComparisonInput[];
  descriptorEvidenceForRoms(ids: readonly string[]): Map<string, boolean>;
  targetsForRom(romId: string): InspectionTarget[];
  targetsForSystem(systemId: string): InspectionTarget[];
  findTarget(fileId: number): InspectionTarget | null;
  contentsForRom(romId: string): RomContentComparisonInput[];
  matchesForRom(romId: string): ContentMatch[];
  definitionsForCatalogue(datId: number, search: string): DatGameComparisonInput[];
  definitionsForRom(romId: string): DatGameComparisonInput[];
  findDefinitionForRom(id: number, romId: string): DatGameComparisonInput | null;
}
