import { isArchiveExtension } from '../components/archives';
import type { SystemCatalogue } from '../systems';

/** ROM eligibility follows the current injected catalogue. */
export class RomFormats {
  constructor(private readonly catalogue: () => SystemCatalogue) {}

  public isScannableRom(extension: string): boolean {
    return isArchiveExtension(extension) || this.catalogue().supportsExtension(extension);
  }
}
