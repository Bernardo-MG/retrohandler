import { lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { childOf } from '../../utils/paths';

export class FileInspector {
  /** Inspect a regular source file under a supplied root without reading the contents. */
  public static async inspectContainedFile(
    root: string,
    relativePath: string
  ): Promise<{ path: string; size: number } | { warning: string }> {
    const sourceRoot = path.resolve(root);
    const sourcePath = path.resolve(sourceRoot, relativePath);
    if (!childOf(sourceRoot, sourcePath)) {
      return { warning: `Unsafe source: ${relativePath}` };
    }
    const info = await lstat(sourcePath).catch(() => null);
    if (!info?.isFile()) {
      return { warning: `Unavailable or linked source: ${relativePath}` };
    }
    const realSource = await realpath(sourcePath).catch(() => '');
    const realRoot = await realpath(root).catch(() => '');
    if (!realRoot || !realSource || !childOf(realRoot, realSource)) {
      return { warning: `Source escapes root: ${relativePath}` };
    }
    return { path: sourcePath, size: info.size };
  }
}
