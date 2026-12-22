import type { Identification, DatComparison } from '../model/identification';
import type { Completeness } from '../model/completeness';
import type { ContentMatch } from '../model/dat-match';
import type { FileObservation } from '../model/rom-file';
import type { FingerprintAlgorithm } from '../model/fingerprint';
import type { StoredContent } from '../model/rom-content';
import type { StoredDatGame } from '../model/dat-game';
import { assignContents, fingerprintStrength } from './content-assignment';
import type { DescriptorInventory } from './descriptor-inventory';
import { isStrongFingerprint } from './fingerprints';

interface ComparisonContext {
  files: readonly FileObservation[];
  contents: readonly StoredContent[];
  matches: readonly ContentMatch[];
}

interface PreparedContext {
  available: StoredContent[];
  currentIds: Set<number>;
  algorithms: Set<FingerprintAlgorithm>;
  uncertain: boolean;
  matchesByGame: Map<number, ContentMatch[]>;
}

interface Candidate {
  game: StoredDatGame;
  result: DatComparison;
  evidence: ContentMatch[];
  historicalAssignment: ContentMatch[];
  signature: string | null;
  evidenceIds: Set<number>;
}

/** Evaluate each explicit DAT definition independently. No parent/clone or disc union is inferred. */
export class CollectionCompletenessEvaluator {
  public compare(game: StoredDatGame, context: ComparisonContext): DatComparison {
    return this.candidate(game, this.prepare(context)).result;
  }

  public evaluate(
    games: readonly StoredDatGame[],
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
    const archivePlaylist = context.contents.some(
      (content) => content.entryPath !== null && /\.m3u8?$/i.test(content.entryPath)
    );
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

  private candidate(game: StoredDatGame, context: PreparedContext): Candidate {
    const { available, currentIds, algorithms, uncertain } = context;
    const entryIds = new Set(game.entries.map((entry) => entry.id));
    const evidence = (context.matchesByGame.get(game.id) ?? []).filter((edge) =>
      entryIds.has(edge.datEntryId)
    );
    const historicalAssignment = this.bestAssignment(evidence);
    const assignment = this.bestAssignment(evidence.filter((edge) => currentIds.has(edge.contentId)));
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
      ? available.filter(
          (content) => !assigned.has(content.id) && !this.isAuxiliary(this.contentName(content))
        ).length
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

  private coversPlaylist(candidate: Candidate, context: ComparisonContext): boolean {
    // A single catalogue definition must cover the registered disc payloads. A missing
    // or uninspected payload with no historical match cannot be linked to an expected disc.
    const matchedContents = this.ids(candidate.historicalAssignment);
    const matchedFiles = new Set(
      context.contents.filter((content) => matchedContents.has(content.id)).map((content) => content.fileId)
    );
    return (
      context.files.every(({ file }) => this.isAuxiliary(file.filename) || matchedFiles.has(file.id)) &&
      context.contents.every(
        (content) => this.isAuxiliary(this.contentName(content)) || matchedContents.has(content.id)
      )
    );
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

  private isAuxiliary(filename: string): boolean {
    return /\.(?:cue|gdi|m3u8?)$/i.test(filename);
  }

  private contentName(content: StoredContent): string {
    return content.entryPath ?? content.filename;
  }

  private ids(matches: readonly ContentMatch[]): Set<number> {
    return new Set(matches.map((match) => match.contentId));
  }

  private equalSets<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
    return a.size === b.size && [...a].every((item) => b.has(item));
  }

  /** Prefer assignments not dependent on an unverified CHD header if equally complete. */
  private bestAssignment(edges: readonly ContentMatch[]): ContentMatch[] {
    const assigned = assignContents(edges);
    if (assigned.some((edge) => edge.algorithm === 'chd_sha1')) {
      const checked = assignContents(edges.filter((edge) => edge.algorithm !== 'chd_sha1'));
      if (checked.length === assigned.length) {
        return checked;
      }
    }
    return assigned;
  }

  private fingerprintSignature(game: StoredDatGame): string | null {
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
}
