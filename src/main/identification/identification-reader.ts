import type { InspectionTarget } from '../../domain/repositories/rom';
import type { RomContentComparisonInput } from '../../domain/services/inspection-evidence';
import type { DatGameComparisonInput } from '../../domain/services/dat-definition';
import type { ContentMatch } from '../../domain/services/inspection-evidence';

export interface IdentificationReader {
  targetsForRom(romId: string): InspectionTarget[];
  targetsForSystem(systemId: string): InspectionTarget[];
  findTarget(fileId: number): InspectionTarget | null;
  contentsForRom(romId: string): RomContentComparisonInput[];
  matchesForRom(romId: string): ContentMatch[];
  definitionsForRom(romId: string): DatGameComparisonInput[];
  findDefinitionForRom(id: number, romId: string): DatGameComparisonInput | null;
}
