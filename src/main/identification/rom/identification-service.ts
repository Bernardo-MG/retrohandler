import type { DatCatalogueSummary } from '../../../domain/model/dat-catalogue';
import type { Identification, DatComparison } from '../../../domain/services/identification-result';
import {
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
import type { RomContentInspector } from './content-inspector';
import { DiscDescriptorReader } from '../../rom/disc-descriptor-reader';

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
    private readonly roms: Pick<RomRepository, 'rebuildMatches'>,
    _inspector: RomContentInspector,
    private readonly datReader = new DatCatalogueReader(),
    private readonly evaluator = new CompletenessEvaluator(),
    private readonly descriptorFormats = new DiscDescriptorReader()
  ) {}

  // Public methods

  public assignDatSystem(id: number, systemId: string): boolean {
    return this.catalogues.assignSystem(id, systemId);
  }

  /** A selected catalogue definition remains comparable even when no content matches it. */
  public async compareRom(romId: string, datGameId: number, signal?: AbortSignal): Promise<DatComparison> {
    const files = await this.observeRom(romId, signal);
    throwIfCancelled(signal);
    const game = this.reader.findDefinitionForRom(datGameId, romId);
    if (!game) {
      throw new Error('DAT game definition not found for the ROM system.');
    }
    return this.evaluator.compare(game, this.comparisonContext(romId, files));
  }

  public async evaluateRom(romId: string, signal?: AbortSignal): Promise<Identification> {
    const files = await this.observeRom(romId, signal);
    const playlist = files.some(({ file }) => this.descriptorFormats.isPlaylist(file.filename));
    const hasDescriptor = playlist || files.some(({ file }) => this.descriptorFormats.supports(file.filename));
    const descriptors = { playlist, known: !hasDescriptor || this.reader.descriptorEvidence(romId) === true };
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
    throwIfCancelled(signal);
    this.roms.rebuildMatches('file', id);
    return this.recordedReceipt(target);
  }

  public async inspectRom(
    romId: string,
    options: IdentificationOptions = {}
  ): Promise<FileInspectionReceipt[]> {
    return this.rebuild('rom', romId, this.romTargets(romId), options);
  }

  public async inspectSystem(
    systemId: string,
    options: IdentificationOptions = {}
  ): Promise<FileInspectionReceipt[]> {
    return this.rebuild('system', systemId, this.reader.targetsForSystem(systemId), options);
  }

  public listDats(): DatCatalogueSummary[] {
    return this.catalogues.listDats();
  }

  public removeDat(id: number): boolean {
    return this.catalogues.removeDat(id);
  }

  // Private methods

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

  private recordedReceipt(target: InspectionTarget): FileInspectionReceipt {
    return {
      fileId: target.id,
      status: target.inspectionStatus === 'pending' ? 'error' :
        target.inspectionStatus === 'inspected' ? 'cached' : target.inspectionStatus,
      ...(target.inspectionStatus === 'pending' ? { message: 'Scan ROMs to collect fingerprints.' } : {})
    };
  }

  private rebuild(
    scope: 'rom' | 'system', id: string, targets: readonly InspectionTarget[], options: IdentificationOptions
  ): FileInspectionReceipt[] {
    throwIfCancelled(options.signal);
    this.roms.rebuildMatches(scope, id);
    const receipts = targets.map((target) => this.recordedReceipt(target));
    if (receipts.length) options.onProgress?.(receipts[receipts.length - 1], receipts.length, receipts.length);
    return receipts;
  }

  private async observeRom(romId: string, signal?: AbortSignal): Promise<FileObservation[]> {
    throwIfCancelled(signal);
    return this.romTargets(romId).map((file) => ({ file, availability: 'available' }));
  }

  private romTargets(romId: string): InspectionTarget[] {
    const targets = this.reader.targetsForRom(romId);
    if (!targets.length) {
      throw new Error('ROM has no registered physical files.');
    }
    return targets;
  }

}
