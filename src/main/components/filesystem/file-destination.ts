import { constants } from 'node:fs';
import { access, realpath } from 'node:fs/promises';
import path from 'node:path';
import { readRegular, statIfExists } from './file-reader';
import { isPortableFilename } from './filename';
import {
  assertSafeDirectory,
  childOf,
  ensureSafeDirectory,
  portablePathKey,
  resolveSafeDirectory
} from './paths';

/** A root-scoped filesystem destination. Resolve and recheck paths on every access. */
export class FileDestination {

  public readonly root: string;

  constructor(
    root: string,
    private readonly protection?: { roots: () => readonly string[]; message: string }
  ) {
    if (!path.isAbsolute(root)) {
      throw new Error('Choose an absolute destination folder.');
    }
    this.root = path.resolve(root);
  }

  // Public methods

  public async ensureParentDirectory(relativePath: string): Promise<string> {
    const target = this.resolvePath(relativePath);
    await ensureSafeDirectory(path.dirname(target));
    return target;
  }

  public async readFile(relativePath: string, maxBytes: number): Promise<Buffer | null> {
    const target = this.resolvePath(relativePath);
    await assertSafeDirectory(path.dirname(target));
    return readRegular(target, maxBytes);
  }

  public relativePathOf(file: string): string {
    if (!childOf(this.root, file)) {
      throw new Error('Invalid export destination path.');
    }
    return path.relative(this.root, file).split(path.sep).join('/');
  }

  public async validateAgainst(
    protectedRoots: readonly string[],
    overlapMessage = 'Destination overlaps a protected directory.'
  ): Promise<void> {
    const destinationKey = portablePathKey(await resolveSafeDirectory(this.root));
    const roots = new Set(protectedRoots.map((root) => path.resolve(root)));
    for (const root of roots) {
      if (this.overlaps(portablePathKey(root), portablePathKey(this.root))) {
        throw new Error(overlapMessage);
      }
    }
    // Also protect canonical source roots, even if the destination does not exist yet.
    for (const root of roots) {
      const realRoot = await realpath(root).catch(() => root);
      if (this.overlaps(portablePathKey(realRoot), destinationKey)) {
        throw new Error(overlapMessage);
      }
    }
  }

  public async validateProtection(): Promise<void> {
    if (this.protection) {
      await this.validateAgainst(this.protection.roots(), this.protection.message);
    }
  }

  /** Check the nearest existing parent without creating any destination directories. */
  public async validateWritable(relativePath: string): Promise<void> {
    const target = this.resolvePath(relativePath);
    let folder = await resolveSafeDirectory(path.dirname(target));
    while (!(await statIfExists(folder))) {
      const parent = path.dirname(folder);
      if (parent === folder) {
        throw new Error(`Destination directory unavailable: ${folder}`);
      }
      folder = parent;
    }
    await access(folder, constants.W_OK | constants.X_OK);
  }

  // Private methods

  private overlaps(a: string, b: string): boolean {
    return a === b || childOf(a, b) || childOf(b, a);
  }

  private resolvePath(relativePath: string): string {
    if (!relativePath.split('/').every(isPortableFilename)) {
      throw new Error('Invalid export destination path.');
    }
    const target = path.join(this.root, ...relativePath.split('/'));
    if (!childOf(this.root, target)) {
      throw new Error('Invalid export destination path.');
    }
    return target;
  }

}
