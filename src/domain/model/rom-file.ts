import { isNumericId } from './numeric-identity';
import { isRomId } from './rom-identity';

export type InspectionStatus = 'pending' | 'inspected' | 'unsupported' | 'error';

export interface RomFileData {
  id: number;
  romId: string;
  relativePath: string;
  filename: string;
  bytes: number;
  modifiedAt: number | null;
  inspectionStatus: InspectionStatus;
}

/** Registered file state; a new physical version invalidates its inspection. */
export class RomFile {

  private state: RomFileData;

  constructor(data: RomFileData) {
    if (
      !isNumericId(data.id) ||
      !isRomId(data.romId) ||
      !data.filename ||
      data.filename === '.' ||
      data.filename === '..' ||
      /[/\\\0]/.test(data.filename) ||
      /\0/.test(data.relativePath) ||
      !Number.isSafeInteger(data.bytes) ||
      data.bytes < 0 ||
      (data.modifiedAt !== null && !Number.isFinite(data.modifiedAt)) ||
      (data.inspectionStatus === 'inspected' && data.modifiedAt === null) ||
      !['pending', 'inspected', 'unsupported', 'error'].includes(data.inspectionStatus)
    ) {
      throw new Error('Invalid registered physical file.');
    }
    this.state = { ...data };
  }

  // Public methods

  public observe(bytes: number, modifiedAt: number | null): boolean {
    if (bytes === this.state.bytes && modifiedAt === this.state.modifiedAt) {
      return false;
    }
    this.state = new RomFile({ ...this.state, bytes, modifiedAt, inspectionStatus: 'pending' }).toData();
    return true;
  }

  public toData(): RomFileData {
    return { ...this.state };
  }

}
