import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import type { RomData } from '../../../domain/model/rom';
import type { DatMatchingProgress, DatMatchingResult } from '../../../contracts/rom-validation';
import type { RomRepository } from '../../../domain/repositories/rom';
import type { SystemCatalogue } from '../../systems/system-catalogue';
import type { DatCatalogueRepository } from '../../../domain/repositories/dat-catalogue';
import type { RomValidationRepository } from '../../../domain/repositories/rom-validation';
import type { RomValidationData } from '../../../domain/model/rom-validation';
import { DatGame } from '../../../domain/model/dat-game';
import { DatEntry } from '../../../domain/model/dat-entry';
import { matchCartridge } from '../../../domain/services/cartridge-validation';
import { agreedDatMetadata } from '../../../domain/services/dat-metadata';
import type { RomMetadataRepository } from '../../../domain/repositories/rom-metadata';
import type { ReferenceCatalogueReader } from '../../../domain/repositories/reference-catalogues';
import type { IdentificationReader } from '../identification-reader';
import type { RomContentInspector } from './content-inspector';
import { throwIfCancelled } from '../../components/cancellation';

/** Explicit validation reads fresh fingerprints and persists only the result. */
export class CartridgeValidationService {

  constructor(
    private readonly reader: Pick<IdentificationReader, 'definitionsForCatalogue' | 'definitionsForGames'>,
    private readonly inspector: Pick<RomContentInspector, 'inspectNew'>,
    private readonly validations: RomValidationRepository,
    private readonly roms: Pick<
      RomRepository,
      'findRom' | 'listForSystem' | 'entryPointsForRom' | 'disksForRom'
    >,
    private readonly catalogues: Pick<DatCatalogueRepository, 'listDats'>,
    private readonly systems: () => SystemCatalogue,
    private readonly metadata: Pick<RomMetadataRepository, 'update'>,
    private readonly references: ReferenceCatalogueReader,
    private readonly transaction: <T>(operation: () => T) => T
  ) {}

  public isEligible(romId: string): boolean {
    const rom = this.roms.findRom(romId)?.toData();
    return !!rom && this.cartridgePath(romId, rom.systemId) !== null;
  }

  private cartridgePath(romId: string, systemId: string): string | null {
    const entries = this.roms.entryPointsForRom(romId);
    return this.systems().get(systemId) !== undefined &&
      entries.length === 1 &&
      this.roms.disksForRom(romId).length === 0
      ? entries[0].relativePath
      : null;
  }

  public async validate(romId: string, datId: number, signal?: AbortSignal): Promise<RomValidationData[]> {
    throwIfCancelled(signal);
    const rom = this.roms.findRom(romId)?.toData();
    const dat = this.catalogues.listDats().find((item) => item.id === datId);
    if (!rom || !dat || dat.systemId !== rom.systemId) {
      throw new Error('DAT catalogue not found for the ROM system.');
    }
    return this.validateRelease(rom, datId, this.loadGames(datId), signal);
  }

  /** Explicitly match all registered releases of the selected DAT's system. */
  public async validateCatalogue(
    datId: number,
    signal?: AbortSignal,
    onProgress?: (progress: DatMatchingProgress) => void
  ): Promise<DatMatchingResult> {
    throwIfCancelled(signal);
    const dat = this.catalogues.listDats().find((item) => item.id === datId);
    if (!dat) {
      throw new Error('DAT catalogue not found.');
    }
    const result: DatMatchingResult = {
      verified: 0,
      ambiguous: 0,
      noMatch: 0,
      skipped: 0,
      errors: 0,
      firstError: null,
      cancelled: false
    };
    const releases = this.roms.listForSystem(dat.systemId);
    const report = () =>
      onProgress?.({
        total: releases.length,
        verified: result.verified,
        ambiguous: result.ambiguous,
        noMatch: result.noMatch,
        skipped: result.skipped,
        errors: result.errors
      });
    report();
    try {
      await setImmediate();
      throwIfCancelled(signal);
      const games = this.loadGames(datId);
      let processed = 0;
      for (const release of releases) {
        throwIfCancelled(signal);
        const rom = release.toData();
        if (this.cartridgePath(rom.id, rom.systemId) === null) {
          result.skipped++;
        } else {
          try {
            const records = await this.validateRelease(rom, datId, games, signal);
            const matches = records.filter(({ datGameId }) => datGameId !== null).length;
            if (matches > 1) {
              result.ambiguous++;
            } else if (matches === 1) {
              result.verified++;
            } else {
              result.noMatch++;
            }
          } catch (reason) {
            throwIfCancelled(signal);
            result.errors++;
            result.firstError ??= `${rom.title}: ${String(reason)}`;
          }
        }
        processed++;
        report();
        if (processed % 50 === 0) {
          await setImmediate();
        }
      }
      throwIfCancelled(signal);
    } catch (reason) {
      if (!signal?.aborted) {
        throw reason;
      }
      result.cancelled = true;
    }
    return result;
  }

  private async validateRelease(
    rom: RomData,
    datId: number,
    games: readonly DatGame[],
    signal?: AbortSignal
  ): Promise<RomValidationData[]> {
    const romId = rom.id;
    const system = this.systems().get(rom.systemId);
    const relativePath = this.cartridgePath(romId, rom.systemId);
    if (!system || relativePath === null) {
      throw new Error('Cartridge validation requires one cartridge entry point and no disks.');
    }
    const inspection = await this.inspector.inspectNew(
      {
        path: rom.path,
        relativePath
      },
      signal
    );
    throwIfCancelled(signal);
    if (
      inspection.status !== 'inspected' ||
      inspection.contents.length !== 1 ||
      !system.extensions.includes(
        path.extname(inspection.contents[0].entryPath ?? relativePath).toLowerCase()
      ) ||
      path.extname(inspection.contents[0].entryPath ?? relativePath).toLowerCase() === '.fds' ||
      inspection.contents[0].fingerprints.some(({ algorithm }) => algorithm === 'chd_sha1')
    ) {
      throw new Error('Cartridge validation requires one supported raw content member.');
    }
    const matches = matchCartridge(inspection.contents[0].fingerprints, games);
    throwIfCancelled(signal);
    // Fingerprinting is finished before opening a short transaction for the two related writes.
    return this.transaction(() => {
      const records = this.validations.replace(
        romId,
        datId,
        matches.map((game) => game.id!)
      );
      if (matches.length) {
        const ids = [
          ...new Set(
            this.validations
              .findForRom(romId)
              .flatMap(({ datGameId }) => (datGameId === null ? [] : [datGameId]))
          )
        ];
        const definitions = this.reader.definitionsForGames(ids);
        if (definitions.length === ids.length) {
          const patch = agreedDatMetadata(definitions, this.references.referenceCatalogues());
          // A registered title may already have been edited; never replace it automatically.
          delete patch.title;
          if (Object.keys(patch).length) {
            this.metadata.update(romId, patch, 'fill-missing');
          }
        }
      }
      return records;
    });
  }

  private loadGames(datId: number): DatGame[] {
    return this.reader.definitionsForCatalogue(datId, '').map(
      (game) =>
        new DatGame(
          game.id,
          game.datId,
          game.name,
          game.parentId,
          game.entries.map((entry) => new DatEntry(entry.id, entry.filename, entry.fingerprints))
        )
    );
  }

}
