import { RomFormats } from '../../src/main/rom/rom-formats';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
import {
  CompositeArchiveReader,
  SevenZipArchiveReader,
  ZipArchiveReader,
  type ArchiveReader
} from '../../src/main/components/archives';
import { FingerprintReader } from '../../src/main/components/hashing/fingerprint-reader';
import type { IdentificationRepository } from '../../src/main/contracts/persistence';
import { IdentificationService } from '../../src/main/identification';
import { DatReader } from '../../src/main/identification/dat/dat-reader';
import { MAX_ROM_BYTES } from '../../src/main/identification/rom/archive-rom-selection';
import { ArchivedRomFingerprint } from '../../src/main/identification/rom/archived-rom-fingerprint';
import { DirectRomFingerprint } from '../../src/main/identification/rom/direct-rom-fingerprint';
import { RomFingerprintReader } from '../../src/main/identification/rom/rom-fingerprint-reader';

export function identificationService(
  repository: IdentificationRepository,
  archive: ArchiveReader = new CompositeArchiveReader([
    new ZipArchiveReader({
      maxArchiveBytes: Number.MAX_SAFE_INTEGER,
      maxEntryBytes: MAX_ROM_BYTES
    }),
    new SevenZipArchiveReader()
  ])
): IdentificationService {
  const reader = new FingerprintReader();
  const catalogue = createDefaultSystemCatalogue();
  const formats = new RomFormats(() => catalogue);
  const fingerprints = new RomFingerprintReader([
    new DirectRomFingerprint(repository, reader, formats),
    new ArchivedRomFingerprint(archive, reader, formats)
  ]);
  return new IdentificationService(repository, fingerprints, new DatReader());
}
