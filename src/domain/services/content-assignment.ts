import type { ContentMatch } from './inspection-evidence';
import type { FingerprintAlgorithm } from '../model/fingerprint';

export function fingerprintStrength(algorithm: FingerprintAlgorithm): number {
  switch (algorithm) {
    case 'sha1':
      return 4;
    case 'md5':
      return 3;
    case 'chd_sha1':
      return 2;
    case 'crc32':
      return 1;
  }
}

/** Maximum one-to-one assignment, using augmenting paths rather than greedy hash counts. */
export function assignContents(matches: readonly ContentMatch[]): ContentMatch[] {
  const edges = new Map<number, ContentMatch[]>();
  for (const match of matches) {
    const candidates = edges.get(match.datEntryId) ?? [];
    candidates.push(match);
    edges.set(match.datEntryId, candidates);
  }
  for (const candidates of edges.values()) {
    candidates.sort(
      (a, b) =>
        fingerprintStrength(b.algorithm) - fingerprintStrength(a.algorithm) || a.contentId - b.contentId
    );
  }
  const entries = new Map<number, ContentMatch>();
  const contents = new Map<number, ContentMatch>();
  for (const entry of edges.keys()) {
    if (!entries.has(entry)) {
      const queue = [entry];
      const visited = new Set(queue);
      const via = new Map<number, ContentMatch>();
      let free: number | null = null;
      for (let index = 0; index < queue.length && free === null; index++) {
        for (const edge of edges.get(queue[index]) ?? []) {
          if (!via.has(edge.contentId)) {
            via.set(edge.contentId, edge);
            const owner = contents.get(edge.contentId);
            if (!owner) {
              free = edge.contentId;
              break;
            }
            if (!visited.has(owner.datEntryId)) {
              queue.push(owner.datEntryId);
              visited.add(owner.datEntryId);
            }
          }
        }
      }
      while (free !== null) {
        const edge = via.get(free);
        if (!edge) {
          throw new Error('Invalid content assignment.');
        }
        const previous = entries.get(edge.datEntryId);
        entries.set(edge.datEntryId, edge);
        contents.set(edge.contentId, edge);
        free = previous?.contentId ?? null;
      }
    }
  }
  return [...entries.values()];
}

/** Prefer assignments not dependent on an unverified CHD header if equally complete. */
export function bestAssignment(edges: readonly ContentMatch[]): ContentMatch[] {
  const assigned = assignContents(edges);
  if (assigned.some((edge) => edge.algorithm === 'chd_sha1')) {
    const checked = assignContents(edges.filter((edge) => edge.algorithm !== 'chd_sha1'));
    if (checked.length === assigned.length) {
      return checked;
    }
  }
  return assigned;
}
