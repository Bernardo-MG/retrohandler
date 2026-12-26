import { lstatSync, type Stats } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';

/** Observe a regular file and recheck its name, canonical path and version around an operation. */
export class RegularFileIdentity {

  private constructor(
    readonly filename: string,
    readonly canonicalFilename: string,
    readonly stats: Stats
  ) {}

  // Public methods

  /** Check ownership before publishing or removing a named file. */
  public static assertOwnedSync(filename: string, identity: Stats, allowMissing = false): Stats | null {
    const current = lstatSync(filename, { throwIfNoEntry: false });
    if (!current && allowMissing) {
      return null;
    }
    if (!current?.isFile() || !RegularFileIdentity.sameFile(identity, current)) {
      throw new Error(`File identity changed: ${filename}`);
    }
    return current;
  }

  public async assertUnchanged(message = 'File changed during reading.'): Promise<void> {
    const canonical = await realpath(this.filename);
    const current = await lstat(this.filename);
    if (canonical !== this.canonicalFilename || !RegularFileIdentity.sameVersion(this.stats, current)) {
      throw new Error(message);
    }
  }

  public static async observe(
    filename: string,
    message = 'File changed during reading.'
  ): Promise<RegularFileIdentity> {
    const absolute = path.resolve(filename);
    const stats = await lstat(absolute);
    if (!stats.isFile()) {
      throw new Error('Not a regular file.');
    }
    const canonical = await realpath(absolute);
    const identity = new RegularFileIdentity(absolute, canonical, stats);
    await identity.assertUnchanged(message);
    return identity;
  }

  /** Compare filesystem objects independently of their contents or type. */
  public static sameFile(first: Stats, second: Stats): boolean {
    return first.dev === second.dev && first.ino === second.ino;
  }

  /** Stronger in-process check; not a persistent fingerprint cache key. */
  public static sameVersion(first: Stats, second: Stats): boolean {
    return (
      first.isFile() &&
      second.isFile() &&
      RegularFileIdentity.sameFile(first, second) &&
      first.size === second.size &&
      first.mtimeMs === second.mtimeMs &&
      first.ctimeMs === second.ctimeMs
    );
  }

}
