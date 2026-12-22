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
    this.state = { ...data, title: Rom.validTitle(data.title), version: Rom.optionalVersion(data.version) };
  }

  public updateTitleAndVersion(title: string, version: string | null): void {
    this.state = { ...this.state, title: Rom.validTitle(title), version: Rom.optionalVersion(version) };
  }

  public toData(): RomData {
    return { ...this.state };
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

/** A scanner supplies an entry and the absolute paths of its associated files. */
export interface DiscoveredRom {
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  files: readonly string[];
}
