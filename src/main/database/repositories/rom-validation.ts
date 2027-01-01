import type { QueryExecutor } from '../../components/sqlite';
import { RomValidation, type RomValidationData } from '../../../domain/model/rom-validation';
import type { RomValidationRepository } from '../../../domain/repositories/rom-validation';

export class SqliteRomValidationRepository implements RomValidationRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public findForRom(romId: string): RomValidationData[] {
    return this.executor.findAll<RomValidationData>({ sql: `
      SELECT id, rom_id AS romId, dat_id AS datId, dat_game_id AS datGameId
      FROM rom_validations WHERE rom_id = ? ORDER BY dat_id, dat_game_id
    ` }, romId).map((row) => new RomValidation(row).toData());
  }

  public findForDat(datId: number): RomValidationData[] {
    return this.executor.findAll<RomValidationData>({ sql: `
      SELECT id, rom_id AS romId, dat_id AS datId, dat_game_id AS datGameId
      FROM rom_validations WHERE dat_id = ? ORDER BY rom_id, dat_game_id
    ` }, datId).map((row) => new RomValidation(row).toData());
  }

  public replace(romId: string, datId: number, gameIds: readonly number[]): RomValidationData[] {
    return this.executor.transaction(() => {
      this.executor.findRequired({ sql: `
        SELECT r.id FROM roms r JOIN dat_sets d ON d.system_id = r.system_id
        WHERE r.id = ? AND d.id = ?
      ` }, romId, datId);
      this.executor.execute({ sql: 'DELETE FROM rom_validations WHERE rom_id = ? AND dat_id = ?' }, romId, datId);
      const ids = gameIds.length ? [...new Set(gameIds)] : [null];
      return ids.map((datGameId) => {
        const row = this.executor.findRequired<{ id: number }>({ sql: `
          INSERT INTO rom_validations (rom_id, dat_id, dat_game_id) VALUES (?, ?, ?) RETURNING id
        ` }, romId, datId, datGameId);
        return new RomValidation({ id: row.id, romId, datId, datGameId }).toData();
      });
    });
  }
}
