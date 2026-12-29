import type { Identification, DatComparison } from './identification-result';
import type { Completeness, CompletenessStatus } from './completeness-result';
import type { ContentMatch } from './inspection-evidence';
import type { FileObservation, ClassifiedContent } from './inspection-evidence';
import { type FingerprintAlgorithm, isStrongFingerprint } from '../model/fingerprint';
import type { DatGameComparisonInput } from '../model/dat-definition';
import { bestAssignment, fingerprintStrength } from './content-assignment';
import type { DescriptorInventory } from './descriptor-inventory';

interface ComparisonContext {
  files: readonly FileObservation[];
  contents: readonly ClassifiedContent[];
  matches: readonly ContentMatch[];
}

interface PreparedContext {
  available: ClassifiedContent[];
  currentIds: Set<number>;
  algorithms: Set<FingerprintAlgorithm>;
  uncertain: boolean;
  matchesByGame: Map<number, ContentMatch[]>;
}

interface Candidate {
  game: DatGameComparisonInput;
  result: DatComparison;
  evidence: ContentMatch[];
  historicalAssignment: ContentMatch[];
  signature: string | null;
  evidenceIds: Set<number>;
}

/** Evaluate each explicit DAT definition independently. No parent/clone or disc union is inferred. */
export class CompletenessEvaluator {

  // Public methods

  public compare(game: DatGameComparisonInput, context: ComparisonContext): DatComparison {
    return this.candidate(game, this.prepare(context)).result;
  }

  /** Evaluate recorded coverage without preparing every release again for each definition. */
  public recordedCoverage(
    games: readonly DatGameComparisonInput[],
    contexts: readonly ComparisonContext[]
  ): Map<number, CompletenessStatus> {
    const groups = new Map<string, PreparedContext[]>();
    const matches = new Map<number, PreparedContext[]>();
    for (const context of contexts) {
      const prepared = this.prepare(context);
      // Without matching edges, only these properties affect the completeness status.
      const key = JSON.stringify([
        prepared.uncertain,
        prepared.available.length === 0,
        [...prepared.algorithms].sort()
      ]);
      const group = groups.get(key) ?? [];
      group.push(prepared);
      groups.set(key, group);
      for (const id of prepared.matchesByGame.keys()) {
        const candidates = matches.get(id) ?? [];
        candidates.push(prepared);
        matches.set(id, candidates);
      }
    }
    const results = new Map<number, CompletenessStatus>();
    for (const game of games) {
      const candidates = matches.get(game.id) ?? [];
      let status: CompletenessStatus = game.entries.length ? 'missing' : 'unknown';
      for (const context of candidates) {
        const current = this.candidate(game, context).result.completeness.status;
        if (current === 'complete') {
          status = current;
          break;
        }
        if (current === 'partial' || (current === 'unknown' && status === 'missing')) {
          status = current;
        }
      }
      if (status === 'missing') {
        for (const group of groups.values()) {
          const unmatched = group.find((context) => !context.matchesByGame.has(game.id));
          if (unmatched && this.candidate(game, unmatched).result.completeness.status === 'unknown') {
            status = 'unknown';
            break;
          }
        }
      }
      results.set(game.id, status);
    }
    return results;
  }

  public evaluate(
    games: readonly DatGameComparisonInput[],
    context: ComparisonContext,
    descriptors: DescriptorInventory
  ): Identification {
    const prepared = this.prepare(context);
    const candidates = games
      .map((game) => this.candidate(game, prepared))
      .filter((item) => item.evidence.length);
    const comparisons = candidates.map(({ result }) => result);
    const pending = context.files.some(
      ({ file, availability }) =>
        availability === 'changed' || (availability !== 'missing' && file.inspectionStatus === 'pending')
    );
    if (pending || !candidates.length) {
      return { status: pending ? 'pending' : 'unknown', completeness: null, comparisons };
    }
    const archivePlaylist = context.contents.some((content) => content.archivedPlaylist);
    const coherent =
      descriptors.playlist && descriptors.known && !archivePlaylist
        ? candidates.filter((candidate) => this.coversPlaylist(candidate, context))
        : [];
    const preferred = this.strongest(coherent.length ? coherent : candidates);
    const first = preferred[0];
    if (preferred.some((candidate) => !this.equivalent(first, candidate))) {
      const owners = new Map<number, Candidate>();
      for (const candidate of preferred) {
        for (const contentId of candidate.evidenceIds) {
          const previous = owners.get(contentId);
          if (previous && !this.equivalent(previous, candidate)) {
            return { status: 'ambiguous', completeness: null, comparisons };
          }
          owners.set(contentId, candidate);
        }
      }
      // Independent discs with different catalogue definitions are not conflicting aliases,
      // but they also do not identify a combined release.
      return { status: 'unknown', completeness: null, comparisons };
    }
    if ((descriptors.playlist || archivePlaylist) && !coherent.length) {
      return { status: 'unknown', completeness: null, comparisons };
    }
    const strongest = preferred.some((candidate) => candidate.result.confidence === 'verified')
      ? 'verified'
      : 'probable';
    const completeness = this.logicalCompleteness(first, preferred, descriptors);
    return { status: strongest, completeness, comparisons };
  }

  // Private methods

  private candidate(game: DatGameComparisonInput, context: PreparedContext): Candidate {
    const { available, currentIds, algorithms, uncertain } = context;
    const entryIds = new Set(game.entries.map((entry) => entry.id));
    const evidence = (context.matchesByGame.get(game.id) ?? []).filter((edge) =>
      entryIds.has(edge.datEntryId)
    );
    const historicalAssignment = bestAssignment(evidence);
    const assignment = bestAssignment(evidence.filter((edge) => currentIds.has(edge.contentId)));
    const assigned = this.ids(assignment);
    const matchedEntries = new Set(assignment.map((edge) => edge.datEntryId));
    const expected = game.entries.length;
    // With no available files, absence is known. Otherwise an unsupported representation
    // or a hashless expected entry cannot establish that the expected content is missing.
    const comparable =
      available.length === 0 ||
      game.entries.every(
        (entry) =>
          matchedEntries.has(entry.id) ||
          entry.fingerprints.some(({ algorithm }) => algorithms.has(algorithm))
      );
    const recomputedEntries = new Set(
      assignment.filter((edge) => edge.algorithm !== 'chd_sha1').map((edge) => edge.datEntryId)
    );
    const unverifiedDisk =
      algorithms.has('chd_sha1') &&
      game.entries.some(
        (entry) =>
          !recomputedEntries.has(entry.id) &&
          entry.fingerprints.some(({ algorithm }) => algorithm === 'chd_sha1')
      );
    const conclusive = expected > 0 && !uncertain && comparable && !unverifiedDisk;
    const missing = conclusive ? expected - assignment.length : null;
    const extra = conclusive
      ? available.filter((content) => !assigned.has(content.id) && !content.auxiliary).length
      : null;
    const status =
      missing === null
        ? 'unknown'
        : missing === 0
          ? 'complete'
          : assignment.length === 0
            ? 'missing'
            : 'partial';
    const confidence = evidence.some((edge) => isStrongFingerprint(edge.algorithm))
      ? 'verified'
      : evidence.length
        ? 'probable'
        : 'unknown';
    return {
      game,
      evidence,
      historicalAssignment,
      signature: this.fingerprintSignature(game),
      evidenceIds: this.ids(evidence),
      result: {
        gameId: game.id,
        datId: game.datId,
        datName: game.datName,
        name: game.name,
        confidence,
        completeness: {
          status,
          expected,
          matched: assignment.length,
          missing,
          extra,
          exact: status === 'complete' && extra === 0
        }
      }
    };
  }

  private coversPlaylist(candidate: Candidate, context: ComparisonContext): boolean {
    // A single catalogue definition must cover the registered disc payloads. A missing
    // or uninspected payload with no historical match cannot be linked to an expected disc.
    const matchedContents = this.ids(candidate.historicalAssignment);
    const matchedFiles = new Set(
      context.contents.filter((content) => matchedContents.has(content.id)).map((content) => content.fileId)
    );
    return (
      context.files.every(({ file, auxiliary }) => auxiliary || matchedFiles.has(file.id)) &&
      context.contents.every((content) => content.auxiliary || matchedContents.has(content.id))
    );
  }

  private equalSets<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
    return a.size === b.size && [...a].every((item) => b.has(item));
  }

  private equivalent(a: Candidate, b: Candidate): boolean {
    if (a.game.id === b.game.id) {
      return true;
    }
    if (a.signature !== null && a.signature === b.signature) {
      return true;
    }
    // Two catalogues using different hash algorithms can describe the same content.
    // Never infer equivalence merely from the title or one shared track.
    const full =
      a.historicalAssignment.length === a.game.entries.length &&
      b.historicalAssignment.length === b.game.entries.length;
    const compatible =
      a.game.name === b.game.name ||
      [...a.historicalAssignment, ...b.historicalAssignment].every((edge) =>
        isStrongFingerprint(edge.algorithm)
      );
    return (
      full && compatible && this.equalSets(this.ids(a.historicalAssignment), this.ids(b.historicalAssignment))
    );
  }

  private fingerprintSignature(game: DatGameComparisonInput): string | null {
    if (!game.entries.length || game.entries.some((entry) => !entry.fingerprints.length)) {
      return null;
    }
    return JSON.stringify(
      game.entries
        .map((entry) =>
          entry.fingerprints
            .map(({ algorithm, hash }) => `${algorithm}:${hash}`)
            .sort()
            .join(',')
        )
        .sort()
    );
  }

  private ids(matches: readonly ContentMatch[]): Set<number> {
    return new Set(matches.map((match) => match.contentId));
  }

  private logicalCompleteness(
    first: Candidate,
    preferred: readonly Candidate[],
    descriptors: DescriptorInventory
  ): Completeness | null {
    if (!descriptors.known) {
      return null;
    }
    const result = first.result.completeness;
    if (
      preferred.some((candidate) => JSON.stringify(candidate.result.completeness) !== JSON.stringify(result))
    ) {
      return null;
    }
    return result;
  }

  private prepare(context: ComparisonContext): PreparedContext {
    const availableFiles = new Set<number>();
    const historicalFiles = new Set<number>();
    let uncertain = false;
    for (const { file, availability } of context.files) {
      if (
        availability === 'available' &&
        (file.inspectionStatus === 'inspected' || file.inspectionStatus === 'unsupported')
      ) {
        availableFiles.add(file.id);
        historicalFiles.add(file.id);
      } else if (
        availability === 'missing' &&
        (file.inspectionStatus === 'inspected' || file.inspectionStatus === 'unsupported')
      ) {
        historicalFiles.add(file.id);
      }
      if (
        availability === 'changed' ||
        availability === 'unavailable' ||
        (availability === 'available' && file.inspectionStatus !== 'inspected')
      ) {
        uncertain = true;
      }
    }
    const available = context.contents.filter((content) => availableFiles.has(content.fileId));
    const historical = new Set(
      context.contents.filter((content) => historicalFiles.has(content.fileId)).map((content) => content.id)
    );
    const currentIds = new Set(available.map((content) => content.id));
    const algorithms = new Set(
      available.flatMap((content) => content.fingerprints.map(({ algorithm }) => algorithm))
    );
    const matchesByGame = new Map<number, ContentMatch[]>();
    for (const edge of context.matches) {
      if (historical.has(edge.contentId)) {
        const matches = matchesByGame.get(edge.gameId) ?? [];
        matches.push(edge);
        matchesByGame.set(edge.gameId, matches);
      }
    }
    return { available, currentIds, algorithms, uncertain, matchesByGame };
  }

  private strongest(candidates: readonly Candidate[]): Candidate[] {
    const strengths = new Map<number, number>();
    for (const candidate of candidates) {
      for (const edge of candidate.evidence) {
        strengths.set(
          edge.contentId,
          Math.max(strengths.get(edge.contentId) ?? 0, fingerprintStrength(edge.algorithm))
        );
      }
    }
    return candidates.filter((candidate) =>
      candidate.evidence.some((edge) => fingerprintStrength(edge.algorithm) === strengths.get(edge.contentId))
    );
  }

}
