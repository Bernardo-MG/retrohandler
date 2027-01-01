import path from 'node:path';
import {
  ArchiveSource,
  assertArchiveEntryCount,
  assertArchiveEntrySize,
  DEFAULT_MAX_ARCHIVE_ENTRIES,
  isArchiveExtension,
  type ArchiveReader
} from '../../components/archives';
import { romRelativePath } from '../../../domain/model/rom-relative-path';
import { childOf, resolveSafeDirectory } from '../../components/filesystem/paths';
import { RegularFileIdentity } from '../../components/filesystem/regular-file-identity';
import { FingerprintReader } from '../../components/hashing/fingerprint-reader';
import type { FingerprintData } from '../../../domain/model/fingerprint';
import { throwIfCancelled } from '../../components/cancellation';
import { MAX_ROM_BYTES } from './limits';
import { streamFingerprints } from './fingerprints';

interface InspectionLocation {
  path: string;
  relativePath: string;
}

interface FileInspection {
  status: 'inspected' | 'unsupported';
  contents: readonly { entryPath: string | null; fingerprints: readonly FingerprintData[] }[];
}

/** Inspect the single raw content member of one registered physical file without extracting or writing it. */
export class RomContentInspector {

  constructor(
    private readonly archives: ArchiveReader,
    private readonly fingerprints = new FingerprintReader()
  ) {}

  // Public methods

  public async inspectNew(target: InspectionLocation, signal?: AbortSignal): Promise<FileInspection> {
    throwIfCancelled(signal);
    return this.inspectObserved(await this.observe(target), target.relativePath, signal);
  }

  private async inspectObserved(
    identity: RegularFileIdentity,
    filename: string,
    signal?: AbortSignal
  ): Promise<FileInspection> {
    const extension = path.extname(filename).toLowerCase();
    const contents = isArchiveExtension(extension)
      ? await this.inspectArchive(identity, signal)
      : extension === '.chd' || extension === '.fds'
        ? []
        : [await this.inspectDirect(identity, signal)];
    await identity.assertUnchanged('Physical file changed during inspection.');
    throwIfCancelled(signal);
    const status =
      contents.length && contents.every((content) => content.fingerprints.length)
        ? 'inspected'
        : 'unsupported';
    return { status, contents };
  }

  // Private methods

  private async inspectArchive(
    identity: RegularFileIdentity,
    signal?: AbortSignal
  ): Promise<FileInspection['contents'][number][]> {
    const scoped = await this.archives.withArchive?.(
      identity.filename,
      (reader, verifiedHandle) =>
        this.inspectArchiveEntries(new ArchiveSource(reader, identity, verifiedHandle), signal),
      signal,
      identity
    );
    return scoped
      ? scoped.result
      : this.inspectArchiveEntries(new ArchiveSource(this.archives, identity), signal);
  }

  private async inspectArchiveEntries(
    source: ArchiveSource,
    signal?: AbortSignal
  ): Promise<FileInspection['contents'][number][]> {
    const entries = await source.list(signal);
    assertArchiveEntryCount(entries.length, DEFAULT_MAX_ARCHIVE_ENTRIES);
    const paths = new Set<string>();
    const members = entries
      .filter((entry) => !entry.directory)
      .map((entry) => {
        const entryPath = romRelativePath(entry.name);
        if (paths.has(entryPath)) {
          throw new Error(`Ambiguous archive member: ${entryPath}`);
        }
        paths.add(entryPath);
        assertArchiveEntrySize(entry.size, MAX_ROM_BYTES, 'ROM entry exceeds size limit.');
        return { entry, entryPath };
      });
    if (
      members.length !== 1 ||
      ['.chd', '.fds'].includes(path.posix.extname(members[0].entryPath).toLowerCase())
    ) {
      return [];
    }
    const contents: FileInspection['contents'][number][] = [];
    for (const { entry, entryPath } of members) {
      throwIfCancelled(signal);
      const fingerprints = await source.readEntry(
        entry,
        async (stream) => streamFingerprints(await this.fingerprints.readStream(stream, entry.size, signal)),
        signal
      );
      contents.push({ entryPath, fingerprints });
    }
    return contents;
  }

  private async inspectDirect(
    identity: RegularFileIdentity,
    signal?: AbortSignal
  ): Promise<FileInspection['contents'][number]> {
    assertArchiveEntrySize(identity.stats.size, MAX_ROM_BYTES, 'ROM exceeds size limit.');
    const hashes = await this.fingerprints.readFile(identity.filename, signal);
    if (hashes.size !== identity.stats.size || hashes.modifiedMs !== identity.stats.mtimeMs) {
      throw new Error('Physical file changed during inspection.');
    }
    return { entryPath: null, fingerprints: streamFingerprints(hashes) };
  }

  private async observe(target: InspectionLocation): Promise<RegularFileIdentity> {
    if (
      !path.isAbsolute(target.path) ||
      path.isAbsolute(target.relativePath) ||
      !!path.win32.parse(target.relativePath).root ||
      romRelativePath(target.relativePath) !== target.relativePath
    ) {
      throw new Error('Invalid registered physical file path.');
    }
    const root = await resolveSafeDirectory(target.path);
    const filename = path.resolve(root, target.relativePath);
    if (path.relative(root, target.path) || !childOf(root, filename)) {
      throw new Error('Physical file is outside the registered ROM directory.');
    }
    const directory = await resolveSafeDirectory(path.dirname(filename));
    if (path.relative(directory, path.dirname(filename))) {
      throw new Error('Physical file directory was redirected.');
    }
    const identity = await RegularFileIdentity.observe(filename, 'Physical file changed during inspection.');
    if (path.relative(filename, identity.canonicalFilename) || !childOf(root, identity.canonicalFilename)) {
      throw new Error(`Path redirected or outside root: ${filename}`);
    }
    return identity;
  }

}
