import type { DatImportReceipt, IdentificationReceipt, IdentificationResult } from '../../shared';
import { throwIfCancelled } from '../utils/cancellation';
import type { FileFingerprint } from '../components/hashing/content-fingerprint';
import type { IdentificationRepository } from '../contracts/persistence';
import { DatReader } from './dat/dat-reader';
import { IdentificationJob, type IdentificationOptions } from './identification-job';
import type { RomFingerprintReader } from './rom/rom-fingerprint-reader';
import type { RomSourceTarget } from './rom/rom-source';

/** Coordinates DAT importing and fingerprint matching independently of Electron. */
export class IdentificationService {
  constructor(
    private readonly repository: Pick<
      IdentificationRepository,
      'importDat' | 'entriesForIdentification' | 'matchFingerprint' | 'saveIdentification'
    >,
    private readonly fingerprints: RomFingerprintReader,
    private readonly datReader: DatReader
  ) {}

  public async importDat(
    filename: string,
    confirmReplacement: (name: string) => Promise<boolean>
  ): Promise<DatImportReceipt | null> {
    const catalogue = await this.datReader.read(filename);
    const imported = this.repository.importDat(catalogue, false);
    if (imported || !(await confirmReplacement(catalogue.name))) {
      return imported;
    }
    return this.repository.importDat(catalogue, true);
  }

  public async identifySystem(
    systemId: string,
    options: IdentificationOptions = {}
  ): Promise<IdentificationReceipt> {
    throwIfCancelled(options.signal, 'Identification cancelled.');
    const entries = this.repository.entriesForIdentification(systemId);
    const job = new IdentificationJob(entries.length, options.onProgress);
    for (const entry of entries) {
      throwIfCancelled(options.signal, 'Identification cancelled.');
      const result = await this.identifyEntry(entry, options.signal);
      job.recordResult(result, entry.filename);
    }
    // Atomic commit only after a completed, uncancelled job.
    throwIfCancelled(options.signal, 'Identification cancelled.');
    this.repository.saveIdentification(job.results);
    return job.receipt;
  }

  private async identifyEntry(target: RomSourceTarget, signal?: AbortSignal): Promise<IdentificationResult> {
    const identity = { romId: target.id };
    let fingerprint: FileFingerprint | null = null;
    try {
      fingerprint = await this.fingerprints.read(target, signal);
      if (!fingerprint) {
        return { ...identity, fingerprint, status: 'unsupported', title: null, datName: null };
      }
      throwIfCancelled(signal, 'Identification cancelled.');
      return { ...identity, fingerprint, ...this.repository.matchFingerprint(fingerprint) };
    } catch {
      throwIfCancelled(signal, 'Identification cancelled.');
      return { ...identity, fingerprint, status: 'error', title: null, datName: null };
    }
  }
}
