import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { childOf } from '../../utils/paths';

type ContainedFileFailure = 'unsafe-path' | 'unavailable-file' | 'outside-root';

export class FileInspector {
  /** Inspect a regular source file under a supplied root without reading the contents. */
  public static async inspectContainedFile(
    root: string,
    relativePath: string
  ): Promise<{ path: string; size: number } | { reason: ContainedFileFailure }> {
    const sourceRoot = path.resolve(root);
    const sourcePath = path.resolve(sourceRoot, relativePath);
    if (!childOf(sourceRoot, sourcePath)) {
      return { reason: 'unsafe-path' };
    }
    const info = await lstat(sourcePath).catch(() => null);
    if (!info?.isFile()) {
      return { reason: 'unavailable-file' };
    }
    const realSource = await realpath(sourcePath).catch(() => '');
    const realRoot = await realpath(root).catch(() => '');
    if (!realRoot || !realSource || !childOf(realRoot, realSource)) {
      return { reason: 'outside-root' };
    }
    return { path: sourcePath, size: info.size };
  }
}
