import { isNumericId } from './numeric-identity';
import { normalizeFingerprints, type FingerprintData } from './fingerprint';

export class DatEntry {

  public readonly fingerprints: readonly FingerprintData[];

  constructor(
    public readonly id: number | null,
    public readonly filename: string,
    fingerprints: readonly FingerprintData[]
  ) {
    if (id !== null && !isNumericId(id)) {
      throw new Error('Invalid dat entry identity.');
    }
    if (!filename.trim() || filename.includes('\0')) {
      throw new Error(`Invalid DAT entry: ${filename}`);
    }
    this.fingerprints = Object.freeze(
      normalizeFingerprints(fingerprints).map((value) => Object.freeze(value))
    );
    Object.freeze(this);
  }

}
