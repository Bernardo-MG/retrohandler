import type { DatGame } from '../model/dat-game';
import { normalizeFingerprints, type FingerprintData } from '../model/fingerprint';

/** Return every exact single-entry definition, without choosing between identical dumps. */
export function matchCartridge(
  fingerprints: readonly FingerprintData[],
  games: readonly DatGame[]
): DatGame[] {
  const actual = new Map(normalizeFingerprints(fingerprints).map(({ algorithm, hash }) => [algorithm, hash]));
  return games.filter((game) => {
    if (game.entries.length !== 1) {
      return false;
    }
    const expected = game.entries[0].fingerprints;
    return (
      expected.length > 0 &&
      expected.every(({ algorithm, hash }) => actual.get(algorithm) === hash)
    );
  });
}
