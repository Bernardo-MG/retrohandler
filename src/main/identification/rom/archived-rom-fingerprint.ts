import { ArchiveSource, type ArchiveReader } from '../../components/archives';
import type { FileFingerprint } from '../../components/hashing/content-fingerprint';
import type { FingerprintReader } from '../../components/hashing/fingerprint-reader';
import { throwIfCancelled } from '../../utils/cancellation';
import { isDirectRom, isRomArchive } from '../../rom/rom-formats';
import { selectRomEntry } from './archive-rom-selection';
import type { RomFingerprintStrategy } from './rom-fingerprint-reader';
import type { RomSource } from './rom-source';

/** Stream the single supported archive entry; never fingerprint the container itself. */
export class ArchivedRomFingerprint implements RomFingerprintStrategy {
  constructor(
    private readonly archive: ArchiveReader,
    private readonly reader: FingerprintReader,
    private readonly supportsDirect = isDirectRom
  ) {}

  public supports(extension: string): boolean {
    return isRomArchive(extension);
  }

  public async fingerprint(file: RomSource, signal?: AbortSignal): Promise<FileFingerprint | null> {
    const source = new ArchiveSource(this.archive, file.identity);
    const entries = await source.list(signal);
    throwIfCancelled(signal);
    const entry = selectRomEntry(entries, this.supportsDirect);
    if (!entry) {
      return null;
    }
    await file.assertUnchanged();
    throwIfCancelled(signal);
    const hashes = await source.readEntry(
      entry,
      (stream) => this.reader.readStream(stream, entry.size, signal),
      signal
    );
    return { ...hashes, modifiedMs: file.stats.mtimeMs };
  }
}
