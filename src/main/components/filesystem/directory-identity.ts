import { lstatSync, type Stats } from 'node:fs';
import { resolveSafeDirectorySync } from './paths';
import { RegularFileIdentity } from './regular-file-identity';

/** Retain the identity of a directory across asynchronous filesystem operations. */
export class DirectoryIdentity {

  private constructor(
    private readonly folder: string,
    readonly canonical: string,
    private readonly stats: Stats
  ) {}

  // Public methods

  public assertUnchanged(): void {
    const canonical = resolveSafeDirectorySync(this.folder);
    const current = lstatSync(canonical, { throwIfNoEntry: false });
    if (
      canonical !== this.canonical ||
      !current?.isDirectory() ||
      !RegularFileIdentity.sameFile(this.stats, current)
    ) {
      throw new Error(`Filesystem directory changed during operation: ${this.folder}`);
    }
  }

  public static observe(folder: string): DirectoryIdentity {
    const canonical = resolveSafeDirectorySync(folder);
    const stats = lstatSync(canonical);
    if (!stats.isDirectory()) {
      throw new Error(`Not a regular directory: ${folder}`);
    }
    return new DirectoryIdentity(folder, canonical, stats);
  }

}
