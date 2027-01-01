import path from 'node:path';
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
    private readonly roms: Pick<RomRepository, 'findRom' | 'entryPointsForRom' | 'disksForRom'>,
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
    return this.systems().get(systemId)?.autoSelectEntryPoint === true &&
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
    const games = this.reader.definitionsForCatalogue(datId, '').map(
      (game) =>
        new DatGame(
          game.id,
          game.datId,
          game.name,
          game.parentId,
          game.entries.map((entry) => new DatEntry(entry.id, entry.filename, entry.fingerprints))
        )
    );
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

}
