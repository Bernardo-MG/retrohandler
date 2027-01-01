import { isNumericId } from './numeric-identity';
import { isRomId } from './rom-identity';
import { romRelativePath } from './rom-relative-path';

export interface RomEntryPointData {
  id: number;
  romId: string;
  relativePath: string;
  label: string | null;
}

export class RomEntryPoint {

  private readonly state: RomEntryPointData;

  constructor(data: RomEntryPointData) {
    if (!isNumericId(data.id) || !isRomId(data.romId) || data.label?.includes('\0')) {
      throw new Error('Invalid ROM entry point.');
    }
    this.state = {
      ...data,
      relativePath: romRelativePath(data.relativePath),
      label: data.label?.trim() || null
    };
  }

  public toData(): RomEntryPointData {
    return { ...this.state };
  }

}
