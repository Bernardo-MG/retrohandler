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
    private readonly reader: Pick<IdentificationReader, 'targetsForRom' | 'definitionsForCatalogue'>,
    private readonly inspector: Pick<RomContentInspector, 'inspectNew'>,
    private readonly validations: RomValidationRepository
  ) {}

  public async validate(romId: string, datId: number, signal?: AbortSignal): Promise<RomValidationData[]> {
    throwIfCancelled(signal);
    const targets = this.reader.targetsForRom(romId);
    if (targets.length !== 1 || targets[0].filename !== targets[0].entryName || targets[0].relativePath !== '.') {
      throw new Error('Cartridge validation requires one registered physical entry file.');
    }
    const inspection = await this.inspector.inspectNew(targets[0], signal);
    throwIfCancelled(signal);
    if (inspection.status !== 'inspected' || inspection.contents.length !== 1 ||
        inspection.contents[0].fingerprints.some(({ algorithm }) => algorithm === 'chd_sha1')) {
      throw new Error('Cartridge validation requires one supported raw content member.');
    }
    const games = this.reader.definitionsForCatalogue(datId, '').map((game) => new DatGame(
      game.id, game.datId, game.name, game.parentId,
      game.entries.map((entry) => new DatEntry(entry.id, entry.filename, entry.fingerprints))
    ));
    const matches = matchCartridge(inspection.contents[0].fingerprints, games);
    throwIfCancelled(signal);
    return this.validations.replace(romId, datId, matches.map((game) => game.id!));
  }
}
