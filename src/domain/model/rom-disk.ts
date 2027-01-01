import { isNumericId } from './numeric-identity';
import { isRomId } from './rom-identity';
import { romRelativePath } from './rom-relative-path';

export interface RomDiskData {
  id: number;
  romId: string;
  relativePath: string;
  number: number | null;
  side: string | null;
  label: string | null;
  /** Null excludes the disk from the launch sequence. */
  order: number | null;
}

export class RomDisk {

  private readonly state: RomDiskData;

  constructor(data: RomDiskData) {
    if (
      !isNumericId(data.id) ||
      !isRomId(data.romId) ||
      (data.number !== null && !isNumericId(data.number)) ||
      (data.order !== null && !isNumericId(data.order)) ||
      data.side?.includes('\0') ||
      data.label?.includes('\0')
    ) {
      throw new Error('Invalid ROM disk.');
    }
    this.state = {
      ...data,
      relativePath: romRelativePath(data.relativePath),
      side: data.side?.trim() || null,
      label: data.label?.trim() || null
    };
  }

  public toData(): RomDiskData {
    return { ...this.state };
  }

}
