import type { FileFingerprint } from '../../components/hashing/content-fingerprint';
import type { FingerprintReader } from '../../components/hashing/fingerprint-reader';
import type { IdentificationRepository } from '../../contracts/persistence';
import type { RomFormats } from '../../rom/rom-formats';
import type { RomFingerprintStrategy } from './rom-fingerprint-reader';
import type { RomSource } from './rom-source';

/** Use the existing persistent size/mtime cache only for directly hashable ROMs. */
export class DirectRomFingerprint implements RomFingerprintStrategy {
  constructor(
    private readonly cache: Pick<IdentificationRepository, 'cachedFingerprint'>,
    private readonly reader: FingerprintReader,
    private readonly formats: RomFormats
  ) {}

  public supports(extension: string): boolean {
    return this.formats.isDirectRom(extension);
  }

  public async fingerprint(file: RomSource, signal?: AbortSignal): Promise<FileFingerprint> {
    const cached = this.cache.cachedFingerprint(
      file.target.source,
      file.target.relativePath,
      file.stats.size,
      file.stats.mtimeMs
    );
    return cached ?? (await this.reader.readFile(file.filename, signal));
  }
}
