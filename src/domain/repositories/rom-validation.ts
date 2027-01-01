import type { RomValidationData } from '../model/rom-validation';

export interface RomValidationRepository {
  findForRom(romId: string): RomValidationData[];
  replace(romId: string, datId: number, gameIds: readonly number[]): RomValidationData[];
}
