import { isNumericId } from './numeric-identity';
import type { DatEntry } from './dat-entry';

export class DatGame {

  public readonly entries: readonly DatEntry[];

  constructor(
    public readonly id: number | null,
    public readonly datId: number | null,
    public readonly name: string,
    public readonly parentId: number | null,
    entries: readonly DatEntry[]
  ) {
    if ([id, datId, parentId].some((value) => value !== null && !isNumericId(value))) {
      throw new Error('Invalid dat game identity.');
    }
    if (!name.trim() || name.includes('\0')) {
      throw new Error(`Invalid or duplicate DAT game: ${name}`);
    }
    if (id !== null && parentId === id) {
      throw new Error(`Circular DAT parent relationship: ${name}`);
    }
    const names = new Set<string>();
    for (const entry of entries) {
      if (names.has(entry.filename)) {
        throw new Error(`Invalid or duplicate DAT entry in ${name}: ${entry.filename}`);
      }
      names.add(entry.filename);
    }
    this.entries = Object.freeze([...entries]);
    Object.freeze(this);
  }

}
