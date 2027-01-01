import type { QueryExecutor } from '../../components/sqlite';
import { RomValidation, type RomValidationData } from '../../../domain/model/rom-validation';
import type { RomValidationRepository } from '../../../domain/repositories/rom-validation';

export class SqliteRomValidationRepository implements RomValidationRepository {

  constructor(private readonly executor: QueryExecutor) {}

  public findForRom(romId: string): RomValidationData[] {
    return this.executor
      .findAll<RomValidationData>('rom-validation.findForRom', romId)
      .map((row) => new RomValidation(row).toData());
  }

  public findForDat(datId: number): RomValidationData[] {
    return this.executor
      .findAll<RomValidationData>('rom-validation.findForDat', datId)
      .map((row) => new RomValidation(row).toData());
  }

  public replace(romId: string, datId: number, gameIds: readonly number[]): RomValidationData[] {
    return this.executor.transaction(() => {
      this.executor.findRequired('rom-validation.requireCompatible', romId, datId);
      this.executor.execute('rom-validation.deleteForRomAndDat', romId, datId);
      const ids = gameIds.length ? [...new Set(gameIds)] : [null];
      return ids.map((datGameId) => {
        const row = this.executor.findRequired<{ id: number }>(
          'rom-validation.insert',
          romId,
          datId,
          datGameId
        );
        return new RomValidation({ id: row.id, romId, datId, datGameId }).toData();
      });
    });
  }

}
