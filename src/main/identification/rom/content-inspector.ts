import path from 'node:path';
import {
  ArchiveSource,
  assertArchiveEntryCount,
  assertArchiveEntrySize,
  DEFAULT_MAX_ARCHIVE_ENTRIES,
  isArchiveExtension,
  type ArchiveReader
} from '../../components/archives';
import { statIfExists } from '../../components/filesystem/file-reader';
import { isFilenameSegment } from '../../components/filesystem/filename';
import { childOf, resolveSafeDirectory } from '../../components/filesystem/paths';
import { RegularFileIdentity } from '../../components/filesystem/regular-file-identity';
import { FingerprintReader } from '../../components/hashing/fingerprint-reader';
import type { FileInspection } from '../../../domain/model/rom-file';
import type { FileAvailability } from '../../../domain/services/inspection-evidence';
import type { InspectionTarget } from '../../../domain/repositories/rom';
import { archiveEntryPath } from '../../../domain/model/rom-content';
import { throwIfCancelled } from '../../components/cancellation';
import { MAX_ROM_BYTES } from './limits';
import { ChdFingerprintReader } from './chd-fingerprint';
import { streamFingerprints } from './fingerprints';

const MAX_ARCHIVE_TOTAL_BYTES = 16 * 1024 * 1024 * 1024;

type InspectionLocation = Pick<InspectionTarget, 'path' | 'entryName' | 'relativePath' | 'filename'>;

export interface InspectionObservation {
  identity: RegularFileIdentity;
  /** Null means an existing inspection still corresponds to the observed file version. */
  inspection: FileInspection | null;
}

/** Inspect every content member of one registered physical file without extracting or writing it. */
export class RomContentInspector {

  constructor(
    private readonly archives: ArchiveReader,
    private readonly fingerprints = new FingerprintReader(),
    private readonly chd = new ChdFingerprintReader()
  ) {}

  // Public methods

  public async availability(target: InspectionTarget, signal?: AbortSignal): Promise<FileAvailability> {
    throwIfCancelled(signal);
    try {
      const identity = await this.observe(target);
      throwIfCancelled(signal);
      return this.sameVersion(target, identity) ? 'available' : 'changed';
    } catch (error) {
      throwIfCancelled(signal);
      return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unavailable';
    }
  }

  public async inspect(target: InspectionTarget, signal?: AbortSignal): Promise<InspectionObservation> {
    throwIfCancelled(signal);
    const identity = await this.observe(target);
    if (target.inspectionStatus === 'inspected' && this.sameVersion(target, identity)) {
      throwIfCancelled(signal);
      return { identity, inspection: null };
    }
    return this.inspectObserved(identity, target.filename, signal);
  }

  public async inspectNew(
    target: InspectionLocation,
    signal?: AbortSignal,
    directories?: Map<string, Promise<string>>
  ): Promise<FileInspection> {
    throwIfCancelled(signal);
    const result = await this.inspectObserved(
      await this.observe(target, directories),
      target.filename,
      signal
    );
    return result.inspection!;
  }

  private async inspectObserved(
    identity: RegularFileIdentity,
    filename: string,
    signal?: AbortSignal
  ): Promise<InspectionObservation> {
    const { size: bytes, mtimeMs: modifiedAt } = identity.stats;
    const extension = path.extname(filename).toLowerCase();
    const contents = isArchiveExtension(extension)
      ? await this.inspectArchive(identity, signal)
      : [await this.inspectDirect(identity, extension, signal)];
    await identity.assertUnchanged('Physical file changed during inspection.');
    throwIfCancelled(signal);
    const status =
      contents.length && contents.every((content) => content.fingerprints.length)
        ? 'inspected'
        : 'unsupported';
    return { identity, inspection: { bytes, modifiedAt, status, contents } };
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
    let total = 0;
    const members = entries
      .filter((entry) => !entry.directory)
      .map((entry) => {
        const entryPath = archiveEntryPath(entry.name);
        if (paths.has(entryPath)) {
          throw new Error(`Ambiguous archive member: ${entryPath}`);
        }
        paths.add(entryPath);
        assertArchiveEntrySize(entry.size, MAX_ROM_BYTES, 'ROM entry exceeds size limit.');
        total += entry.size;
        if (total > MAX_ARCHIVE_TOTAL_BYTES) {
          throw new Error('Archive inspection exceeds 16 GiB of uncompressed data.');
        }
        return { entry, entryPath };
      });
    const contents: FileInspection['contents'][number][] = [];
    for (const { entry, entryPath } of members) {
      throwIfCancelled(signal);
      const fingerprints = await source.readEntry(
        entry,
        async (stream) => {
          if (path.posix.extname(entryPath).toLowerCase() === '.chd') {
            const fingerprint = await this.chd.readStream(stream, entry.size, signal);
            return fingerprint ? [fingerprint] : [];
          }
          return streamFingerprints(await this.fingerprints.readStream(stream, entry.size, signal));
        },
        signal
      );
      contents.push({ entryPath, bytes: entry.size, fingerprints });
    }
    return contents;
  }

  private async inspectDirect(
    identity: RegularFileIdentity,
    extension: string,
    signal?: AbortSignal
  ): Promise<FileInspection['contents'][number]> {
    if (extension === '.chd') {
      const fingerprint = await this.chd.readFile(identity, signal);
      return { entryPath: null, bytes: identity.stats.size, fingerprints: fingerprint ? [fingerprint] : [] };
    }
    const hashes = await this.fingerprints.readFile(identity.filename, signal);
    if (hashes.size !== identity.stats.size || hashes.modifiedMs !== identity.stats.mtimeMs) {
      throw new Error('Physical file changed during inspection.');
    }
    return { entryPath: null, bytes: hashes.size, fingerprints: streamFingerprints(hashes) };
  }

  private async observe(
    target: InspectionLocation,
    directories?: Map<string, Promise<string>>
  ): Promise<RegularFileIdentity> {
    const resolveDirectory = (folder: string): Promise<string> => {
      if (!directories) {
        return resolveSafeDirectory(folder);
      }
      const key = path.resolve(folder);
      let resolved = directories.get(key);
      if (!resolved) {
        resolved = resolveSafeDirectory(key);
        directories.set(key, resolved);
      }
      return resolved;
    };
    if (
      !path.isAbsolute(target.path) ||
      !isFilenameSegment(target.filename) ||
      !isFilenameSegment(target.entryName) ||
      path.isAbsolute(target.relativePath) ||
      !!path.win32.parse(target.relativePath).root ||
      target.relativePath.split(/[/\\]/).includes('..') ||
      target.relativePath !== path.normalize(target.relativePath)
    ) {
      throw new Error('Invalid registered physical file path.');
    }
    const root = await resolveDirectory(target.path);
    const filename = path.resolve(root, target.relativePath, target.filename);
    if (path.relative(root, target.path) || !childOf(root, filename)) {
      throw new Error('Physical file is outside the registered ROM directory.');
    }
    const entry = path.join(root, target.entryName);
    const entryInfo = await statIfExists(entry);
    if (
      entryInfo &&
      ((!entryInfo.isDirectory() && !entryInfo.isFile()) ||
        (entryInfo.isDirectory() && !childOf(entry, filename)))
    ) {
      throw new Error('Physical file is outside the ROM entry boundary.');
    }
    const directory = await resolveDirectory(path.dirname(filename));
    if (path.relative(directory, path.dirname(filename))) {
      throw new Error('Physical file directory was redirected.');
    }
    const identity = await RegularFileIdentity.observe(filename, 'Physical file changed during inspection.');
    if (path.relative(filename, identity.canonicalFilename) || !childOf(root, identity.canonicalFilename)) {
      throw new Error(`Path redirected or outside root: ${filename}`);
    }
    return identity;
  }

  private sameVersion(target: InspectionTarget, identity: RegularFileIdentity): boolean {
    return identity.stats.size === target.bytes && identity.stats.mtimeMs === target.modifiedAt;
  }

}
