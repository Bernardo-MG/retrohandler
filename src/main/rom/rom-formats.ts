import { isArchiveExtension } from '../components/archives';
import { currentSystemCatalogue, type SystemCatalogue } from '../systems';

// Container/disc formats need dedicated fingerprint readers, not raw ROM hashing.
const INVENTORY_ONLY = new Set(['.cue', '.gdi', '.chd', '.iso', '.cso', '.pbp', '.cdi', '.bin', '.wad']);

/** ROM eligibility is separate from system inference and archive format recognition. */
export class RomFormats {
  private readonly scanning: ReadonlySet<string>;


  constructor(catalogue: SystemCatalogue) {
    const enabled = catalogue.list().filter((system) => system.enabled);
    const additional = catalogue.snapshot().additionalFormats;
    this.scanning = new Set([...additional, ...enabled.flatMap((system) => system.extensions)]);
  }

  public isDirectRom(extension: string): boolean {
    const normalized = extension.toLowerCase();
    return !isRomArchive(normalized) && !INVENTORY_ONLY.has(normalized) && this.scanning.has(normalized);
  }

  public isScannableRom(extension: string): boolean {
    return isRomArchive(extension) || this.scanning.has(extension.toLowerCase());
  }
}

let cachedCatalogue: SystemCatalogue | undefined;
let cachedFormats: RomFormats;

function currentFormats(): RomFormats {
  const catalogue = currentSystemCatalogue();
  if (catalogue !== cachedCatalogue) {
    cachedFormats = new RomFormats(catalogue);
    cachedCatalogue = catalogue;
  }
  return cachedFormats;
}

export function isRomArchive(extension: string): boolean {
  return isArchiveExtension(extension);
}

export function isDirectRom(extension: string): boolean {
  return currentFormats().isDirectRom(extension);
}

export function isScannableRom(extension: string): boolean {
  return currentFormats().isScannableRom(extension);
}
