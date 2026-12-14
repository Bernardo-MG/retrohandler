import { realpathSync, type Stats } from 'node:fs';
import { mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { RegularFileIdentity } from './regular-file-identity';
import { statIfExists, statIfExistsSync } from './file-reader';

/** Test strict lexical containment; callers must resolve filesystem aliases separately. */
export function childOf(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

/** Export paths can end up on a case-insensitive removable filesystem. */
export function portablePathKey(value: string): string {
  return value.toLowerCase();
}

const canonicalKey = (p: string) =>
  process.platform === 'win32' ? portablePathKey(path.normalize(p)) : path.normalize(p);
function assertRegularDirectory(info: Stats, filename: string): void {
  if (!info.isDirectory() || info.isSymbolicLink()) {
    throw new Error(`Directory redirected or not a directory: ${filename}`);
  }
}

function isExpandedAlias(current: string, canonical: string, canonicalParent: string): boolean {
  // Windows may expand an 8.3 alias without redirecting the directory.
  return (
    process.platform === 'win32' &&
    /~[0-9]+(?:\.[^.]*)?$/.test(path.basename(current)) &&
    canonicalKey(path.dirname(canonical)) === canonicalKey(canonicalParent)
  );
}

function matchesDirectory(info: Stats, resolved: Stats | null): boolean {
  return (
    !!resolved &&
    resolved.isDirectory() &&
    !resolved.isSymbolicLink() &&
    RegularFileIdentity.sameFile(info, resolved)
  );
}

/** Resolve an ordinary directory path, including any not-yet-created descendants. */
export async function resolveSafeDirectory(folder: string): Promise<string> {
  const current = path.resolve(folder);
  const parent = path.dirname(current);
  const canonicalParent = parent === current ? current : await resolveSafeDirectory(parent);
  const expected = parent === current ? current : path.join(canonicalParent, path.basename(current));
  const st = await statIfExists(current);
  if (!st) {
    return expected;
  }
  assertRegularDirectory(st, current);
  const canonical = await realpath(current);
  if (canonicalKey(canonical) === canonicalKey(expected)) {
    return canonical;
  }
  if (isExpandedAlias(current, canonical, canonicalParent)) {
    const resolved = await statIfExists(canonical);
    if (matchesDirectory(st, resolved)) {
      return canonical;
    }
  }
  throw new Error(`Directory redirected or not a directory: ${current}`);
}

/** Synchronous directory resolution for operations that must not yield. */
export function resolveSafeDirectorySync(folder: string): string {
  const current = path.resolve(folder);
  const parent = path.dirname(current);
  const canonicalParent = parent === current ? current : resolveSafeDirectorySync(parent);
  const expected = parent === current ? current : path.join(canonicalParent, path.basename(current));
  const st = statIfExistsSync(current);
  if (!st) {
    return expected;
  }
  assertRegularDirectory(st, current);
  const canonical = realpathSync.native(current);
  if (canonicalKey(canonical) === canonicalKey(expected)) {
    return canonical;
  }
  if (isExpandedAlias(current, canonical, canonicalParent)) {
    const resolved = statIfExistsSync(canonical);
    if (matchesDirectory(st, resolved)) {
      return canonical;
    }
  }
  throw new Error(`Directory redirected or not a directory: ${current}`);
}

export async function assertSafeDirectory(folder: string): Promise<void> {
  await resolveSafeDirectory(folder);
}

export async function ensureSafeDirectory(folder: string): Promise<void> {
  await assertSafeDirectory(folder);
  await mkdir(folder, { recursive: true });
  await assertSafeDirectory(folder);
}

/** Check a path under an already resolved root without accepting redirected children. */
export async function assertUnredirectedPath(root: string, filename: string): Promise<void> {
  const canonical = await realpath(filename);
  const contained = !path.relative(root, canonical) || childOf(root, canonical);
  if (!contained || path.relative(filename, canonical)) {
    throw new Error(`Path redirected or outside root: ${filename}`);
  }
}
