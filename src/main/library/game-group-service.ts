import type { GameGroup } from '../../contracts/library/library-browse';
import type { GameRepository } from '../../domain/repositories/game';
import type { LibraryReader } from './library-ports';

/** Combine game mutations with the library projection required by the editor. */
export class GameGroupService {

  constructor(
    private readonly games: Pick<GameRepository, 'createGame' | 'renameGame' | 'setGame' | 'removeGame'>,
    private readonly reader: Pick<LibraryReader, 'findGame' | 'listGames'>
  ) {}

  // Public methods

  public assign(id: number | null, ids: readonly string[]) {
    return this.games.setGame(id, ids);
  }

  public create(title: string, romIds: readonly string[]): GameGroup {
    return this.group(this.games.createGame(title, romIds).id);
  }

  public list() {
    return this.reader.listGames();
  }

  public remove(id: number) {
    return this.games.removeGame(id);
  }

  public rename(id: number, title: string): GameGroup {
    return this.group(this.games.renameGame(id, title).id);
  }

  // Private methods

  private group(id: number): GameGroup {
    const group = this.reader.findGame(id);
    if (!group) {
      throw new Error('Game group not found.');
    }
    return group;
  }

}
