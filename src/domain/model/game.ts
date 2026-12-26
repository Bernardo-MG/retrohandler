import { isNumericId } from './numeric-identity';

export class Game<Id extends number | null = number | null> {

  public get title(): string {
    return this._title;
  }

  private _title: string;

  constructor(
    public readonly id: Id,
    title: string
  ) {
    if (id !== null && !isNumericId(id)) {
      throw new Error('Invalid game identity.');
    }
    this._title = Game.validTitle(title);
  }

  // Public methods

  public rename(title: string): void {
    this._title = Game.validTitle(title);
  }

  // Private methods

  private static validTitle(title: string): string {
    if (typeof title !== 'string' || title.includes('\0')) {
      throw new Error('Invalid metadata text.');
    }
    const name = title.trim();
    if (!name) {
      throw new Error('Game title must not be empty.');
    }
    return name;
  }

}
