import { isNumericId } from './numeric-identity';
import { isRomId } from './rom-identity';

export interface RomValidationData {
  id: number;
  romId: string;
  datId: number;
  datGameId: number | null;
}

/** A completed comparison with one DAT catalogue. */
export class RomValidation {

  private readonly state: RomValidationData;

  constructor(data: RomValidationData) {
    if (
      !isNumericId(data.id) ||
      !isRomId(data.romId) ||
      !isNumericId(data.datId) ||
      (data.datGameId !== null && !isNumericId(data.datGameId))
    ) {
      throw new Error('Invalid ROM validation identity.');
    }
    this.state = { ...data };
  }

  public toData(): RomValidationData {
    return { ...this.state };
  }

}
