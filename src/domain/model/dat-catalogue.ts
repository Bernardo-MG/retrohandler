import { isSystemId } from './system-identity';
import { isNumericId } from './numeric-identity';
import { DatEntry } from './dat-entry';
import { DatGame } from './dat-game';
import type { FingerprintData } from './fingerprint';

export interface DatCatalogueSummary {
  id: number;
  name: string;
  systemId: string;
  games: number;
  entries: number;
}

export interface DatEntryDefinition {
  filename: string;
  fingerprints: readonly FingerprintData[];
}

export interface DatGameDefinition {
  name: string;
  parent: string | null;
  entries: readonly DatEntryDefinition[];
}

export interface DatCatalogueDefinition {
  name: string;
  games: readonly DatGameDefinition[];
}

export class DatCatalogue {

  public readonly name: string;

  constructor(
    public readonly id: number | null,
    name: string,
    public readonly systemId: string
  ) {
    if (id !== null && !isNumericId(id)) {
      throw new Error('Invalid dat catalogue identity.');
    }
    if (!isSystemId(systemId)) {
      throw new Error('Invalid system ID.');
    }
    this.name = DatCatalogue.validName(name);
    Object.freeze(this);
  }

  // Public methods

  /** Validate an import as a whole before replacing any existing catalogue. */
  public static normalize(dat: DatCatalogueDefinition): DatCatalogueDefinition {
    const name = DatCatalogue.validName(dat.name);
    const parents = new Map<string, string | null>();
    let hasFingerprints = false;
    const games = dat.games.map((game) => {
      if (parents.has(game.name)) {
        throw new Error(`Invalid or duplicate DAT game: ${game.name}`);
      }
      const entries = game.entries.map((entry) => new DatEntry(null, entry.filename, entry.fingerprints));
      const validated = new DatGame(null, null, game.name, null, entries);
      parents.set(validated.name, game.parent);
      hasFingerprints ||= validated.entries.some((entry) => entry.fingerprints.length > 0);
      return {
        name: validated.name,
        parent: game.parent,
        entries: validated.entries.map(({ filename, fingerprints }) => ({ filename, fingerprints }))
      };
    });
    if (!hasFingerprints) {
      throw new Error('No supported content hashes found in DAT.');
    }
    // Walk the parent chains iteratively: malformed catalogues must not exhaust the call stack.
    const checked = new Set<string>();
    for (const game of games) {
      let current: string | null = game.name;
      const chain = new Set<string>();
      while (current !== null && !checked.has(current)) {
        if (chain.has(current)) {
          throw new Error(`Circular DAT parent relationship: ${current}`);
        }
        if (!parents.has(current)) {
          throw new Error(`DAT parent not found: ${current}`);
        }
        chain.add(current);
        current = parents.get(current) ?? null;
      }
      for (const visited of chain) {
        checked.add(visited);
      }
    }
    return { name, games };
  }

  // Private methods

  private static validName(name: string): string {
    const value = name.trim();
    if (!value || value.length > 250 || value.includes('\0')) {
      throw new Error('Invalid DAT catalogue name.');
    }
    return value;
  }

}
