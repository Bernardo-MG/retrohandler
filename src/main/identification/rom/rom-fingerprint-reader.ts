import { throwIfCancelled } from '../../utils/cancellation';
import type { FileFingerprint } from '../../components/hashing/content-fingerprint';
import { RomSource, type RomTarget } from './rom-source';

export interface RomFingerprintStrategy {
  supports(extension: string): boolean;
  fingerprint(file: RomSource, signal?: AbortSignal): Promise<FileFingerprint | null>;
}

/** Select an explicit strategy and validate the source around its work. */
export class RomFingerprintReader {
  constructor(private readonly strategies: readonly RomFingerprintStrategy[]) {}

  public async read(target: RomTarget, signal?: AbortSignal): Promise<FileFingerprint | null> {
    throwIfCancelled(signal);
    const strategy = this.strategyFor(target.extension);
    if (!strategy) {
      return null;
    }
    const file = await RomSource.resolve(target);
    throwIfCancelled(signal);
    const fingerprint = await strategy.fingerprint(file, signal);
    await file.assertUnchanged();
    throwIfCancelled(signal);
    return fingerprint;
  }

  private strategyFor(extension: string): RomFingerprintStrategy | undefined {
    return this.strategies.find((strategy) => strategy.supports(extension));
  }
}
