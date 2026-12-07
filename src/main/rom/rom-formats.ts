import { isArchiveExtension } from '../components/archives/archive-formats';
import type { SystemCatalogue } from '../systems';

// Container/disc formats need dedicated fingerprint readers, not raw ROM hashing.
const INVENTORY_ONLY = new Set(['.cue', '.gdi', '.chd', '.iso', '.cso', '.pbp', '.cdi', '.bin', '.wad']);

/** ROM eligibility follows the current injected catalogue. */
export class RomFormats {
  constructor(private readonly catalogue: () => SystemCatalogue) {}

  public isDirectRom(extension: string): boolean {
    const normalized = extension.toLowerCase();
    return (
      !isArchiveExtension(normalized) &&
      !INVENTORY_ONLY.has(normalized) &&
      this.catalogue().supportsExtension(normalized)
    );
  }

  public isScannableRom(extension: string): boolean {
    return isArchiveExtension(extension) || this.catalogue().supportsExtension(extension);
  }
}
