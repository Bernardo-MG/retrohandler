import path from 'node:path';
import type { RomRepository } from '../../../domain/repositories/rom';
import type { SystemCatalogue } from '../../systems/system-catalogue';
import type { DatCatalogueRepository } from '../../../domain/repositories/dat-catalogue';
import type { RomValidationRepository } from '../../../domain/repositories/rom-validation';
import type { RomValidationData } from '../../../domain/model/rom-validation';
import { DatGame } from '../../../domain/model/dat-game';
import { DatEntry } from '../../../domain/model/dat-entry';
import { matchCartridge } from '../../../domain/services/cartridge-validation';
import type { IdentificationReader } from '../identification-reader';
import type { RomContentInspector } from './content-inspector';
import { throwIfCancelled } from '../../components/cancellation';

/** Explicit validation reads fresh fingerprints and persists only the result. */
export class CartridgeValidationService {

  constructor(
    private readonly reader: Pick<IdentificationReader, 'definitionsForCatalogue'>,
    private readonly inspector: Pick<RomContentInspector, 'inspectNew'>,
    private readonly validations: RomValidationRepository,
    private readonly roms: Pick<RomRepository, 'findRom' | 'entryPointsForRom' | 'disksForRom'>,
    private readonly catalogues: Pick<DatCatalogueRepository, 'listDats'>,
    private readonly systems: () => SystemCatalogue
  ) {}

  public async validate(romId: string, datId: number, signal?: AbortSignal): Promise<RomValidationData[]> {
    throwIfCancelled(signal);
    const rom = this.roms.findRom(romId)?.toData();
    const dat = this.catalogues.listDats().find((item) => item.id === datId);
    if (!rom || !dat || dat.systemId !== rom.systemId) {
      throw new Error('DAT catalogue not found for the ROM system.');
    }
    const system = this.systems().get(rom.systemId);
    const entries = this.roms.entryPointsForRom(romId);
    if (
      system?.autoSelectEntryPoint !== true ||
      entries.length !== 1 ||
      this.roms.disksForRom(romId).length !== 0
    ) {
      throw new Error('Cartridge validation requires one cartridge entry point and no disks.');
    }
    const inspection = await this.inspector.inspectNew(
      {
        path: rom.path,
        relativePath: entries[0].relativePath
      },
      signal
    );
    throwIfCancelled(signal);
    if (
      inspection.status !== 'inspected' ||
      inspection.contents.length !== 1 ||
      !system.extensions.includes(
        path.extname(inspection.contents[0].entryPath ?? entries[0].relativePath).toLowerCase()
      ) ||
      path.extname(inspection.contents[0].entryPath ?? entries[0].relativePath).toLowerCase() === '.fds' ||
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
    return this.validations.replace(
      romId,
      datId,
      matches.map((game) => game.id!)
    );
  }

}
