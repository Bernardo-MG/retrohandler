import type { DatCatalogueSummary } from '../../../domain/model/dat-catalogue';
import type { Identification, DatComparison } from '../../../domain/services/identification-result';
import {
  sameInspectionTarget,
  type InspectionTarget,
  type RomRepository
} from '../../../domain/repositories/rom';
import type { DatCatalogueRepository } from '../../../domain/repositories/dat-catalogue';
import type { FileObservation } from './inspection-observation';
import type { FileInspectionReceipt } from '../../../contracts/identification';
import type { IdentificationReader } from '../identification-reader';
import { throwIfCancelled } from '../../components/cancellation';
import { DatCatalogueReader } from '../dat/dat-catalogue-reader';
import { CompletenessEvaluator } from '../../../domain/services/completeness';
import type { RomContentInspector, InspectionObservation } from './content-inspector';
import { DiscDescriptorReader } from '../../rom/disc-descriptor-reader';
import { DescriptorInventoryReader } from './descriptor-inventory';

import type { DatGameQuery, DatGameRecord, DatGameDetails } from '../../../contracts/dat-browse';
import type { LibraryPage } from '../../../contracts/library/library-browse';

export interface IdentificationOptions {
  signal?: AbortSignal;
  onProgress?: (receipt: FileInspectionReceipt, processed: number, total: number) => void;
}

/** Orchestrate reads outside write transactions, publishing each complete file inspection atomically. */
export class IdentificationService {

  constructor(
    private readonly reader: IdentificationReader,
    private readonly catalogues: DatCatalogueRepository,
    private readonly roms: Pick<RomRepository, 'saveInspection'>,
    private readonly inspector: RomContentInspector,
    private readonly datReader = new DatCatalogueReader(),
    private readonly evaluator = new CompletenessEvaluator(),
    private readonly descriptors = new DescriptorInventoryReader(),
    private readonly descriptorFormats = new DiscDescriptorReader()
  ) {}

  // Public methods

  public assignDatSystem(id: number, systemId: string): boolean {
    return this.catalogues.assignSystem(id, systemId);
  }

  /** A selected catalogue definition remains comparable even when no content matches it. */
  public async compareRom(romId: string, datGameId: number, signal?: AbortSignal): Promise<DatComparison> {
    const files = await this.observeRom(romId, signal);
    this.assertSnapshot(romId, files);
    throwIfCancelled(signal);
    const game = this.reader.findDefinitionForRom(datGameId, romId);
    if (!game) {
      throw new Error('DAT game definition not found for the ROM system.');
    }
    return this.evaluator.compare(game, this.comparisonContext(romId, files));
  }

  public async evaluateRom(romId: string, signal?: AbortSignal): Promise<Identification> {
    const files = await this.observeRom(romId, signal);
    const descriptors = await this.descriptors.read(files, signal);
    this.assertSnapshot(romId, files);
    throwIfCancelled(signal);
    return this.evaluator.evaluate(
      this.reader.definitionsForRom(romId),
      this.comparisonContext(romId, files),
      descriptors
    );
  }

  public getDatGame(id: number): DatGameDetails | null {
    const details = this.reader.getDatGame(id);
    if (!details) {
      return null;
    }
    const catalogue = this.catalogues.listDats().find((item) => item.id === details.definition.datId);
    if (!catalogue) {
      throw new Error('DAT catalogue not found.');
    }
    const targets = this.reader.targetsForSystem(catalogue.systemId);
    const releases = new Map<string, FileObservation[]>();
    for (const file of targets) {
      const files = releases.get(file.romId) ?? [];
      files.push({ file, availability: 'available' });
      releases.set(file.romId, files);
    }
    let recordedCoverage: DatGameDetails['recordedCoverage'] = 'unknown';
    if (details.definition.entries.length && !releases.size) {
      recordedCoverage = 'missing';
    } else {
      let allMissing = releases.size > 0;
      for (const [romId, files] of releases) {
        // Evaluate the last recorded inventory only; no filesystem access is performed.
        const { completeness } = this.evaluator.compare(
          details.definition,
          this.comparisonContext(romId, files)
        );
        if (completeness.status === 'complete') {
          recordedCoverage = 'complete';
          break;
        }
        if (completeness.status === 'partial') {
          recordedCoverage = 'partial';
        }
        allMissing &&= completeness.status === 'missing';
      }
      if (allMissing && recordedCoverage !== 'complete') {
        recordedCoverage = 'missing';
      }
    }
    return { ...details, recordedCoverage };
  }

  public queryDatGames(query: DatGameQuery): LibraryPage<DatGameRecord> {
    return this.reader.queryDatGames(query);
  }

  public async importDat(
    filename: string,
    systemId: string,
    replaceExisting: boolean,
    signal?: AbortSignal
  ): Promise<DatCatalogueSummary | null> {
    const dat = await this.datReader.read(filename, signal);
    throwIfCancelled(signal);
    return this.catalogues.importDat(dat, systemId, replaceExisting);
  }

  public async inspectFile(id: number, signal?: AbortSignal): Promise<FileInspectionReceipt> {
    const target = this.reader.findTarget(id);
    if (!target) {
      throw new Error('Registered physical file not found.');
    }
    return this.inspectTarget(target, signal);
  }

  public async inspectRom(
    romId: string,
    options: IdentificationOptions = {}
  ): Promise<FileInspectionReceipt[]> {
    return this.inspectTargets(this.romTargets(romId), options);
  }

  public async inspectSystem(
    systemId: string,
    options: IdentificationOptions = {}
  ): Promise<FileInspectionReceipt[]> {
    return this.inspectTargets(this.reader.targetsForSystem(systemId), options);
  }

  public listDats(): DatCatalogueSummary[] {
    return this.catalogues.listDats();
  }

  public removeDat(id: number): boolean {
    return this.catalogues.removeDat(id);
  }

  // Private methods

  private assertSnapshot(romId: string, files: readonly FileObservation[]): void {
    const current = this.reader.targetsForRom(romId);
    if (
      current.length !== files.length ||
      current.some((target, index) => !sameInspectionTarget(target, files[index].file))
    ) {
      throw new Error('ROM files changed during identification.');
    }
  }

  private assertTarget(target: InspectionTarget): void {
    const current = this.reader.findTarget(target.id);
    if (!current || !sameInspectionTarget(current, target)) {
      throw new Error('Registered physical file changed during inspection.');
    }
  }

  private comparisonContext(romId: string, files: readonly FileObservation[]) {
    const auxiliary = (name: string) =>
      this.descriptorFormats.supports(name) || this.descriptorFormats.isPlaylist(name);
    return {
      files: files.map(({ file, availability }) => ({
        file,
        availability,
        auxiliary: auxiliary(file.filename)
      })),
      contents: this.reader.contentsForRom(romId).map(({ filename, ...content }) => ({
        ...content,
        auxiliary: auxiliary(content.entryPath ?? filename),
        archivedPlaylist: content.entryPath !== null && this.descriptorFormats.isPlaylist(content.entryPath)
      })),
      matches: this.reader.matchesForRom(romId)
    };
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
      this.roms.saveInspection(target, {
        status: 'error',
        bytes: target.bytes,
        modifiedAt: target.modifiedAt,
        contents: []
      });
      return { fileId: target.id, status: 'error', message };
    }
    throwIfCancelled(signal);
    if (observation.inspection) {
      this.roms.saveInspection(target, observation.inspection);
      return { fileId: target.id, status: observation.inspection.status };
    }
    this.assertTarget(target);
    return { fileId: target.id, status: 'cached' };
  }

  private async inspectTargets(
    targets: readonly InspectionTarget[],
    options: IdentificationOptions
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

  private async observeRom(romId: string, signal?: AbortSignal): Promise<FileObservation[]> {
    const files: FileObservation[] = [];
    for (const file of this.romTargets(romId)) {
      files.push({ file, availability: await this.inspector.availability(file, signal) });
    }
    return files;
  }

  private romTargets(romId: string): InspectionTarget[] {
    const targets = this.reader.targetsForRom(romId);
    if (!targets.length) {
      throw new Error('ROM has no registered physical files.');
    }
    return targets;
  }

}
