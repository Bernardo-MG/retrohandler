import { isArchiveExtension } from '../components/archives/archive-formats';
import type { SystemCatalogue } from '../systems';

// Container/disc formats need dedicated fingerprint readers, not raw ROM hashing.
const INVENTORY_ONLY = new Set(['.cue', '.gdi', '.chd', '.iso', '.cso', '.pbp', '.cdi', '.bin', '.wad']);

/** ROM eligibility follows the injected catalogue; the extension cache belongs to this instance. */
export class RomFormats {
  private current?: SystemCatalogue;
  private scanning: ReadonlySet<string> = new Set();

  constructor(private readonly catalogue: () => SystemCatalogue) {}

  public isDirectRom(extension: string): boolean {
    const normalized = extension.toLowerCase();
    return (
      !isArchiveExtension(normalized) && !INVENTORY_ONLY.has(normalized) && this.extensions().has(normalized)
    );
  }

  public isScannableRom(extension: string): boolean {
    return isArchiveExtension(extension) || this.extensions().has(extension.toLowerCase());
  }

  private extensions(): ReadonlySet<string> {
    const catalogue = this.catalogue();
    if (catalogue !== this.current) {
      this.scanning = new Set(catalogue.list().flatMap((system) => system.extensions));
      this.current = catalogue;
    }
    return this.scanning;
  }
}
