import { normalizeFingerprints } from './fingerprint';
import type { DatGameDefinition } from './dat-game';

export interface CollectionDat {
  name: string;
  games: readonly DatGameDefinition[];
}

export interface DatCatalogue {
  id: number;
  name: string;
}

export interface DatCatalogueReceipt extends DatCatalogue {
  games: number;
  entries: number;
}

/** Validate an import as a whole before replacing any existing catalogue. */
export function normalizeDat(dat: CollectionDat): CollectionDat {
  const name = dat.name.trim();
  if (!name || name.length > 250 || name.includes('\0')) {
    throw new Error('Invalid DAT catalogue name.');
  }
  const parents = new Map<string, string | null>();
  let hasFingerprints = false;
  const games = dat.games.map((game) => {
    if (!game.name.trim() || game.name.includes('\0') || parents.has(game.name)) {
      throw new Error(`Invalid or duplicate DAT game: ${game.name}`);
    }
    parents.set(game.name, game.parent);
    const names = new Set<string>();
    const entries = game.entries.map((entry) => {
      if (!entry.filename.trim() || entry.filename.includes('\0') || names.has(entry.filename)) {
        throw new Error(`Invalid or duplicate DAT entry in ${game.name}: ${entry.filename}`);
      }
      names.add(entry.filename);
      const fingerprints = normalizeFingerprints(entry.fingerprints);
      hasFingerprints ||= fingerprints.length > 0;
      return { filename: entry.filename, fingerprints };
    });
    return { name: game.name, parent: game.parent, entries };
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
