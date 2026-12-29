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

import type { DatGameQuery, DatGameRecord, DatGameDetails, DatCoverage } from '../../../contracts/dat-browse';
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
    private readonly roms: Pick<RomRepository, 'saveInspection' | 'saveInspections'>,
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
    const contexts = this.recordedContexts(details.definition.datId);
    return {
      ...details,
      recordedCoverage: this.evaluator.recordedCoverage([details.definition], contexts).get(id) ?? 'unknown'
    };
  }

  public getDatCoverage(datId: number): DatCoverage {
    const counts: DatCoverage = { complete: 0, partial: 0, missing: 0, unknown: 0 };
    const contexts = this.recordedContexts(datId);
    for (const status of this.evaluator
      .recordedCoverage(this.reader.definitionsForCatalogue(datId, ''), contexts)
      .values()) {
      counts[status]++;
    }
    return counts;
  }

  public queryDatGames(query: DatGameQuery): LibraryPage<DatGameRecord> {
    const contexts = this.recordedContexts(query.datId);
    if (!query.coverage) {
      const page = this.reader.queryDatGames(query);
      const games = page.items.map((item) => {
        const game = this.reader.getDatGame(item.id);
        if (!game) {
          throw new Error('DAT game not found.');
        }
        return game.definition;
      });
      const coverage = this.evaluator.recordedCoverage(games, contexts);
      return {
        total: page.total,
        items: page.items.map((item) => ({ ...item, recordedCoverage: coverage.get(item.id) ?? 'unknown' }))
      };
    }
    const games = this.reader.definitionsForCatalogue(query.datId, query.search);
    const coverage = this.evaluator.recordedCoverage(games, contexts);
    const items = games
      .map((game) => ({
        id: game.id,
        name: game.name,
        parentId: game.parentId,
        recordedCoverage: coverage.get(game.id) ?? 'unknown'
      }))
      .filter((item) => item.recordedCoverage === query.coverage);
    // Match SQLite NOCASE ordering (ASCII only).
    const fold = (name: string) => name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
    items.sort((a, b) => Buffer.compare(Buffer.from(fold(a.name)), Buffer.from(fold(b.name))) || a.id - b.id);
    return { total: items.length, items: items.slice(query.offset, query.offset + query.limit) };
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

  private recordedContexts(datId: number) {
    const catalogue = this.catalogues.listDats().find((item) => item.id === datId);
    if (!catalogue) {
      return [];
    }
    const releases = new Map<string, FileObservation[]>();
    for (const file of this.reader.targetsForSystem(catalogue.systemId)) {
      const files = releases.get(file.romId) ?? [];
      files.push({ file, availability: 'available' });
      releases.set(file.romId, files);
    }
    return [...releases].map(([romId, files]) => this.comparisonContext(romId, files));
  }

  private async inspectTarget(
    target: InspectionTarget,
    signal?: AbortSignal,
    save: RomRepository['saveInspection'] = (target, inspection) =>
      this.roms.saveInspection(target, inspection)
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
      save(target, {
        status: 'error',
        bytes: target.bytes,
        modifiedAt: target.modifiedAt,
        contents: []
      });
      return { fileId: target.id, status: 'error', message };
    }
    throwIfCancelled(signal);
    if (observation.inspection) {
      save(target, observation.inspection);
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
    for (let offset = 0; offset < targets.length; offset += 100) {
      const pending: Parameters<RomRepository['saveInspections']>[0][number][] = [];
      const batch: FileInspectionReceipt[] = [];
      for (const target of targets.slice(offset, offset + 100)) {
        batch.push(
          await this.inspectTarget(target, options.signal, (target, inspection) => {
            pending.push({ target, inspection });
          })
        );
      }
      throwIfCancelled(options.signal);
      this.roms.saveInspections(pending);
      for (const receipt of batch) {
        receipts.push(receipt);
        options.onProgress?.(receipt, receipts.length, targets.length);
      }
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
