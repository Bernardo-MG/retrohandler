import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { childOf } from '../../utils/paths';
import { readRegular } from '../filesystem/file-reader';
import { isPortableFilename } from '../filesystem/filename';
import {
  assertSafeDirectory,
  ensureSafeDirectory,
  portablePathKey,
  resolveSafeDirectory
} from '../filesystem/paths';

/** A root-scoped filesystem destination. Resolve and recheck paths on every access. */
export class FileDestination {
  public readonly root: string;

  constructor(root: string) {
    if (!path.isAbsolute(root)) {
      throw new Error('Choose an absolute destination folder.');
    }
    this.root = path.resolve(root);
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

  public supportsRelativePath(relativePath: string): boolean {
    return relativePath.split('/').every(isPortableFilename);
  }

  /** Exports may be copied to case-insensitive removable media even on Linux. */
  public collisionKey(relativePath: string): string {
    return portablePathKey(this.resolvePath(relativePath));
  }

  public async assertSafeParent(relativePath: string): Promise<string> {
    const target = this.resolvePath(relativePath);
    await assertSafeDirectory(path.dirname(target));
    return target;
  }

  public async readFile(relativePath: string, maxBytes: number): Promise<Buffer | null> {
    return readRegular(await this.assertSafeParent(relativePath), maxBytes);
  }

  public async ensureParentDirectory(relativePath: string): Promise<string> {
    const target = this.resolvePath(relativePath);
    await ensureSafeDirectory(path.dirname(target));
    return target;
  }

  public relativePathOf(file: string): string {
    if (!childOf(this.root, file)) {
      throw new Error('Invalid export destination path.');
    }
    return path.relative(this.root, file).split(path.sep).join('/');
  }

  private resolvePath(relativePath: string): string {
    if (!this.supportsRelativePath(relativePath)) {
      throw new Error('Invalid export destination path.');
    }
    const target = path.join(this.root, ...relativePath.split('/'));
    if (!childOf(this.root, target)) {
      throw new Error('Invalid export destination path.');
    }
    return target;
  }

  private overlaps(a: string, b: string): boolean {
    return a === b || childOf(a, b) || childOf(b, a);
  }
}
