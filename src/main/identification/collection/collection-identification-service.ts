import type { Identification, DatComparison } from '../../../domain/model/identification';
import type { DatCatalogueReceipt } from '../../../domain/model/dat-catalogue';
import type { FileObservation, InspectionTarget } from '../../../domain/model/rom-file';
import type { FileInspectionReceipt } from '../../../contracts/collection-identification';
import type { CollectionIdentificationRepository } from '../../../domain/repositories/identification';
import { throwIfCancelled } from '../../utils/cancellation';
import { CollectionDatReader } from '../dat/collection-dat-reader';
import { CollectionCompletenessEvaluator } from '../../../domain/services/completeness';
import type { CollectionContentInspector, InspectionObservation } from './content-inspector';
import { DescriptorInventoryReader } from './descriptor-inventory';
import { sameInspectionTarget } from '../../../domain/services/inspection-target';

export interface CollectionIdentificationOptions {
  signal?: AbortSignal;
  onProgress?: (receipt: FileInspectionReceipt, processed: number, total: number) => void;
}

/** Orchestrate reads outside write transactions, publishing each complete file inspection atomically. */
export class CollectionIdentificationService {
  constructor(
    private readonly repository: CollectionIdentificationRepository,
    private readonly inspector: CollectionContentInspector,
    private readonly datReader = new CollectionDatReader(),
    private readonly evaluator = new CollectionCompletenessEvaluator(),
    private readonly descriptors = new DescriptorInventoryReader()
  ) {}

  public async importDat(
    filename: string,
    confirmReplacement: (name: string) => Promise<boolean>,
    signal?: AbortSignal
  ): Promise<DatCatalogueReceipt | null> {
    const dat = await this.datReader.read(filename, signal);
    throwIfCancelled(signal);
    const receipt = this.repository.importDat(dat, false);
    if (receipt) {
      return receipt;
    }
    const confirmed = await confirmReplacement(dat.name);
    throwIfCancelled(signal);
    return confirmed ? this.repository.importDat(dat, true) : null;
  }

  public listDats(): DatCatalogueReceipt[] {
    return this.repository.listDats();
  }

  public removeDat(id: number): boolean {
    return this.repository.removeDat(id);
  }

  public async inspectFile(id: number, signal?: AbortSignal): Promise<FileInspectionReceipt> {
    const target = this.repository.findTarget(id);
    if (!target) {
      throw new Error('Registered physical file not found.');
    }
    return this.inspectTarget(target, signal);
  }

  public async inspectRom(
    romId: string,
    options: CollectionIdentificationOptions = {}
  ): Promise<FileInspectionReceipt[]> {
    return this.inspectTargets(this.romTargets(romId), options);
  }

  public async inspectSystem(
    systemId: string,
    options: CollectionIdentificationOptions = {}
  ): Promise<FileInspectionReceipt[]> {
    return this.inspectTargets(this.repository.targetsForSystem(systemId), options);
  }

  public async evaluateRom(romId: string, signal?: AbortSignal): Promise<Identification> {
    const files = await this.observeRom(romId, signal);
    const descriptors = await this.descriptors.read(files, signal);
    this.assertSnapshot(romId, files);
    throwIfCancelled(signal);
    return this.evaluator.evaluate(
      this.repository.definitionsForRom(romId),
      {
        files,
        contents: this.repository.contentsForRom(romId),
        matches: this.repository.matchesForRom(romId)
      },
      descriptors
    );
  }

  /** A selected catalogue definition remains comparable even when no content matches it. */
  public async compareRom(romId: string, datGameId: number, signal?: AbortSignal): Promise<DatComparison> {
    const files = await this.observeRom(romId, signal);
    this.assertSnapshot(romId, files);
    throwIfCancelled(signal);
    const game = this.repository.findDefinition(datGameId);
    if (!game) {
      throw new Error('DAT game definition not found.');
    }
    return this.evaluator.compare(game, {
      files,
      contents: this.repository.contentsForRom(romId),
      matches: this.repository.matchesForRom(romId)
    });
  }

  private async inspectTargets(
    targets: readonly InspectionTarget[],
    options: CollectionIdentificationOptions
  ): Promise<FileInspectionReceipt[]> {
    throwIfCancelled(options.signal);
    const receipts: FileInspectionReceipt[] = [];
    for (const target of targets) {
      const receipt = await this.inspectTarget(target, options.signal);
      receipts.push(receipt);
      options.onProgress?.(receipt, receipts.length, targets.length);
      throwIfCancelled(options.signal);
    }
    return receipts;
  }

  private async inspectTarget(
    target: InspectionTarget,
    signal?: AbortSignal
  ): Promise<FileInspectionReceipt> {
    throwIfCancelled(signal);
    let observation: InspectionObservation;
    try {
      observation = await this.inspector.inspect(target, signal);
      await observation.identity.assertUnchanged('Physical file changed during inspection.');
    } catch (error) {
      throwIfCancelled(signal);
      this.assertTarget(target);
      const message = error instanceof Error ? error.message : String(error);
      // A missing file does not erase the last known identity. Availability is evaluated separately.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return { fileId: target.id, status: 'missing', message };
      }
      this.repository.saveInspection(target, {
        status: 'error',
        bytes: target.bytes,
        modifiedAt: target.modifiedAt,
        contents: []
      });
      return { fileId: target.id, status: 'error', message };
    }
    throwIfCancelled(signal);
    if (observation.inspection) {
      this.repository.saveInspection(target, observation.inspection);
      return { fileId: target.id, status: observation.inspection.status };
    }
    this.assertTarget(target);
    return { fileId: target.id, status: 'cached' };
  }

  private romTargets(romId: string): InspectionTarget[] {
    const targets = this.repository.targetsForRom(romId);
    if (!targets.length) {
      throw new Error('ROM has no registered physical files.');
    }
    return targets;
  }

  private async observeRom(romId: string, signal?: AbortSignal): Promise<FileObservation[]> {
    const files: FileObservation[] = [];
    for (const file of this.romTargets(romId)) {
      files.push({ file, availability: await this.inspector.availability(file, signal) });
    }
    return files;
  }

  private assertTarget(target: InspectionTarget): void {
    const current = this.repository.findTarget(target.id);
    if (!current || !sameInspectionTarget(current, target)) {
      throw new Error('Registered physical file changed during inspection.');
    }
  }

  private assertSnapshot(romId: string, files: readonly FileObservation[]): void {
    const current = this.repository.targetsForRom(romId);
    if (
      current.length !== files.length ||
      current.some((target, index) => !sameInspectionTarget(target, files[index].file))
    ) {
      throw new Error('ROM files changed during identification.');
    }
  }
}
