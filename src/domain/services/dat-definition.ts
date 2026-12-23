import { DatCatalogue } from '../model/dat-catalogue';
import { DatEntry } from '../model/dat-entry';
import { DatGame } from '../model/dat-game';
import type { FingerprintData } from '../model/fingerprint';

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

/** Read projection enriched with the catalogue display name. */
export interface DatGameComparisonInput {
  id: number;
  datId: number;
  name: string;
  parentId: number | null;
  entries: (DatEntryDefinition & { id: number })[];
  datName: string;
}

/** Validate an import as a whole before replacing any existing catalogue. */
export function normalizeDat(dat: DatCatalogueDefinition): DatCatalogueDefinition {
  const catalogue = new DatCatalogue(null, dat.name);
  const parents = new Map<string, string | null>();
  let hasFingerprints = false;
  const games = dat.games.map((game) => {
    if (!game.name.trim() || game.name.includes('\0') || parents.has(game.name)) {
      throw new Error(`Invalid or duplicate DAT game: ${game.name}`);
    }
    parents.set(game.name, game.parent);
    const entries = game.entries.map((entry) => new DatEntry(null, entry.filename, entry.fingerprints));
    const validated = new DatGame(null, null, game.name, null, entries);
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
  return { name: catalogue.name, games };
}
