import { isArchiveExtension } from '../components/archives';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../systems';

/** ROM eligibility is separate from system inference and archive format recognition. */
export class RomFormats {
  private readonly scanning: ReadonlySet<string>;
  private readonly identification: ReadonlySet<string>;

  constructor(catalogue: SystemCatalogue) {
    const enabled = catalogue.list().filter((system) => system.enabled);
    const additional = catalogue.snapshot().additionalFormats;
    this.scanning = new Set([
      ...additional.scanning,
      ...enabled.flatMap((system) => system.scanning.extensions)
    ]);
    this.identification = new Set([
      ...additional.identification,
      ...enabled.flatMap((system) => system.identification.extensions)
    ]);
  }

  public isDirectRom(extension: string): boolean {
    return !isRomArchive(extension) && this.identification.has(extension.toLowerCase());
  }

  public isScannableRom(extension: string): boolean {
    return isRomArchive(extension) || this.scanning.has(extension.toLowerCase());
  }
}

const defaults = new RomFormats(createDefaultSystemCatalogue());

export function isRomArchive(extension: string): boolean {
  return isArchiveExtension(extension);
}

export function isDirectRom(extension: string): boolean {
  return defaults.isDirectRom(extension);
}

export function isScannableRom(extension: string): boolean {
  return defaults.isScannableRom(extension);
}
