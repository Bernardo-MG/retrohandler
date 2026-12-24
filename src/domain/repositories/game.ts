import type { Game } from '../model/game';

export interface GameRepository {
  createGame(title: string, romIds: readonly string[]): Game<number>;
  renameGame(id: number, title: string): Game<number>;
  setGame(id: number | null, romIds: readonly string[]): number;
  removeGame(id: number): boolean;
}
