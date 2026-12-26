import { isRomId } from '../../../domain/model/rom-identity';
import { isIntegerInRange } from '../../../contracts/validation';
import { Game } from '../../../domain/model/game';
import type { GameRepository } from '../../../domain/repositories/game';
import type { QueryExecutor } from '../../components/sqlite';

const NAMESPACE = 'game';

export class SqliteGameRepository implements GameRepository {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public createGame(title: string, romIds: readonly string[]): Game<number> {
    const name = new Game(null, title).title;
    const ids = this.romIds(romIds);
    return this.executor.transaction(() => {
      const { id } = this.executor.findRequired<{ id: number }>(`${NAMESPACE}.insertGame`, name);
      this.assign(id, ids);
      return this.requireGame(id);
    });
  }

  /** The foreign key unsets membership; releases and their dependent records remain intact. */
  public removeGame(id: number): boolean {
    this.validateGameId(id);
    return this.executor.execute(`${NAMESPACE}.removeGame`, id) > 0;
  }

  public renameGame(id: number, title: string): Game<number> {
    this.validateGameId(id);
    return this.executor.transaction(() => {
      const game = this.requireGame(id);
      game.rename(title);
      if (!this.executor.execute(`${NAMESPACE}.renameGame`, game.title, id)) {
        throw new Error('Game group not found.');
      }
      return game;
    });
  }

  /** A null group removes the selected relationships without modifying ROM metadata or files. */
  public setGame(gameId: number | null, romIds: readonly string[]): number {
    const ids = this.romIds(romIds);
    if (gameId !== null) {
      this.validateGameId(gameId);
    }
    return this.executor.transaction(() => {
      if (gameId !== null) {
        this.requireGame(gameId);
      }
      this.assign(gameId, ids);
      return ids.length;
    });
  }

  // Private methods

  private assign(gameId: number | null, ids: readonly string[]): void {
    for (const id of ids) {
      if (!this.executor.execute(`${NAMESPACE}.assignGame`, gameId, id)) {
        throw new Error(`ROM not found in the library: ${id}`);
      }
    }
    this.executor.execute('rom.deleteUnusedGames');
  }

  private requireGame(id: number): Game<number> {
    const game = this.executor.findOne<{ id: number; title: string }>(`${NAMESPACE}.findGame`, id);
    if (!game) {
      throw new Error('Game group not found.');
    }
    return new Game(game.id, game.title);
  }

  private romIds(romIds: readonly string[]): string[] {
    if (!Array.isArray(romIds) || !romIds.length) {
      throw new Error('Select at least one valid ROM.');
    }
    const ids = [...new Set(romIds)];
    if (ids.some((romId) => !isRomId(romId))) {
      throw new Error('Select at least one valid ROM.');
    }
    return ids;
  }

  private validateGameId(id: number): void {
    if (!isIntegerInRange(id, 1, Number.MAX_SAFE_INTEGER)) {
      throw new Error('Invalid game group ID.');
    }
  }

}
