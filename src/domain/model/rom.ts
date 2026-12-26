import { isNumericId } from './numeric-identity';
import { isRomId } from './rom-identity';
import { isSystemId } from './system-identity';

/** A logical release, independent of its physical files and optional game grouping. */
export interface RomData {
  id: string;
  gameId: number | null;
  systemId: string;
  title: string;
  version: string | null;
  path: string;
  entryName: string;
}

/** A release owns its title and version; location and membership are persisted separately. */
export class Rom {

  private state: RomData;

  constructor(data: RomData) {
    if (
      !isRomId(data.id) ||
      !isSystemId(data.systemId) ||
      (data.gameId !== null && !isNumericId(data.gameId)) ||
      !data.path ||
      data.path.includes('\0') ||
      !data.entryName ||
      data.entryName === '.' ||
      data.entryName === '..' ||
      /[/\\\0]/.test(data.entryName)
    ) {
      throw new Error('Invalid ROM identity or location.');
    }
    this.state = { ...data, title: Rom.validTitle(data.title), version: Rom.optionalVersion(data.version) };
  }

  // Public methods

  public toData(): RomData {
    return { ...this.state };
  }

  public updateTitleAndVersion(title: string, version: string | null): void {
    this.state = { ...this.state, title: Rom.validTitle(title), version: Rom.optionalVersion(version) };
  }

  public static validTitle(title: string): string {
    if (typeof title !== 'string' || title.includes('\0')) {
      throw new Error('Invalid metadata text.');
    }
    const value = title.trim();
    if (!value) {
      throw new Error('Invalid ROM title: must not be empty.');
    }
    return value;
  }

  // Private methods

  private static optionalVersion(value: string | null): string | null {
    if (value === null) {
      return null;
    }
    if (typeof value !== 'string' || value.includes('\0')) {
      throw new Error('Invalid metadata text.');
    }
    return value.trim() || null;
  }

}
