import type { DatCatalogueSummary } from '../../../domain/model/dat-catalogue';
import type { RomValidationRepository } from '../../../domain/repositories/rom-validation';
import type { Identification, DatComparison } from '../../../domain/services/identification-result';
import type { DatCatalogueRepository } from '../../../domain/repositories/dat-catalogue';
import type { IdentificationReader } from '../identification-reader';
import { throwIfCancelled } from '../../components/cancellation';
import { DatCatalogueReader } from '../dat/dat-catalogue-reader';

import type { DatGameQuery, DatGameRecord, DatGameDetails, DatCoverage } from '../../../contracts/dat-browse';
import type { LibraryPage } from '../../../contracts/library/library-browse';

/** Read persisted DAT validation results without accessing ROM files. */
export class IdentificationService {

  constructor(
    private readonly reader: IdentificationReader,
    private readonly catalogues: DatCatalogueRepository,
    private readonly validations: Pick<RomValidationRepository, 'findForRom' | 'findForDat'>,
    private readonly datReader = new DatCatalogueReader()
  ) {}

  // Public methods

  public assignDatSystem(id: number, systemId: string): boolean {
    return this.catalogues.assignSystem(id, systemId);
  }

  /** A selected catalogue definition remains comparable even when no content matches it. */
  public async compareRom(romId: string, datGameId: number, signal?: AbortSignal): Promise<DatComparison> {
    throwIfCancelled(signal);
    const game = this.reader.findDefinitionForRom(datGameId, romId);
    if (!game) {
      throw new Error('DAT game definition not found for the ROM system.');
    }
    const exact = this.validations.findForRom(romId).some((record) => record.datGameId === datGameId);
    return {
      gameId: game.id,
      datId: game.datId,
      datName: game.datName,
      name: game.name,
      confidence: exact ? 'verified' : 'unknown',
      completeness: exact
        ? { status: 'complete', expected: 1, matched: 1, missing: 0, extra: 0, exact: true }
        : {
            status: 'unknown',
            expected: game.entries.length,
            matched: 0,
            missing: null,
            extra: null,
            exact: false
          }
    };
  }

  public async evaluateRom(romId: string, signal?: AbortSignal): Promise<Identification> {
    throwIfCancelled(signal);
    const records = this.validations.findForRom(romId);
    const ids = [
      ...new Set(records.flatMap((record) => (record.datGameId === null ? [] : [record.datGameId])))
    ];
    const comparisons: DatComparison[] = this.reader.definitionsForGames(ids).map((game) => ({
      gameId: game.id,
      datId: game.datId,
      datName: game.datName,
      name: game.name,
      confidence: 'verified',
      completeness: { status: 'complete', expected: 1, matched: 1, missing: 0, extra: 0, exact: true }
    }));
    return {
      status:
        comparisons.length > 1
          ? 'ambiguous'
          : comparisons.length
            ? 'verified'
            : records.length
              ? 'unknown'
              : 'pending',
      completeness: comparisons[0]?.completeness ?? null,
      comparisons
    };
  }

  public async evaluateRoms(ids: readonly string[], signal?: AbortSignal): Promise<Identification[]> {
    throwIfCancelled(signal);
    if (!ids.length) {
      return [];
    }
    return Promise.all(ids.map((id) => this.evaluateRom(id, signal)));
  }

  public getDatGame(id: number): DatGameDetails | null {
    const details = this.reader.getDatGame(id);
    if (!details) {
      return null;
    }
    return {
      ...details,
      recordedCoverage: this.coverageFor(details.definition.datId, [details.definition]).get(id) ?? 'unknown'
    };
  }

  public getDatCoverage(datId: number): DatCoverage {
    const counts: DatCoverage = { complete: 0, partial: 0, missing: 0, unknown: 0 };
    for (const status of this.coverageFor(datId, this.reader.definitionsForCatalogue(datId, '')).values()) {
      counts[status]++;
    }
    return counts;
  }

  public queryDatGames(query: DatGameQuery): LibraryPage<DatGameRecord> {
    if (!query.coverage) {
      const page = this.reader.queryDatGames(query);
      const games = page.items.map((item) => {
        const game = this.reader.getDatGame(item.id);
        if (!game) {
          throw new Error('DAT game not found.');
        }
        return game.definition;
      });
      const coverage = this.coverageFor(query.datId, games);
      return {
        total: page.total,
        items: page.items.map((item) => ({ ...item, recordedCoverage: coverage.get(item.id) ?? 'unknown' }))
      };
    }
    const games = this.reader.definitionsForCatalogue(query.datId, query.search);
    const coverage = this.coverageFor(query.datId, games);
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

  public listDats(): DatCatalogueSummary[] {
    return this.catalogues.listDats();
  }

  public removeDat(id: number): boolean {
    return this.catalogues.removeDat(id);
  }

  // Private methods

  private coverageFor(datId: number, games: ReturnType<IdentificationReader['definitionsForCatalogue']>) {
    const matched = new Set(this.validations.findForDat(datId).map((record) => record.datGameId));
    return new Map(
      games.map((game) => [game.id, matched.has(game.id) ? ('complete' as const) : ('unknown' as const)])
    );
  }

}
