import { DatEntry, type DatEntryDefinition } from './dat-entry';

export interface DatGameDefinition {
  name: string;
  parent: string | null;
  entries: readonly DatEntryDefinition[];
}

export class DatGame {
  public readonly entries: readonly DatEntry[];

  constructor(public readonly id: number | null, public readonly datId: number | null, public readonly name: string, public readonly parentId: number | null, entries: readonly DatEntry[]) {
    if (!name.trim() || name.includes('\0')) {
      throw new Error(`Invalid or duplicate DAT game: ${name}`);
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

/** Read projection enriched with the catalogue display name. */
export interface StoredDatGame {
  id: number;
  datId: number;
  name: string;
  parentId: number | null;
  entries: (DatEntryDefinition & { id: number })[];
  datName: string;
}
