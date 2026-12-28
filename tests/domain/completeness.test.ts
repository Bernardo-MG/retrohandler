import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CompletenessEvaluator } from '../../src/domain/services/completeness';
import type { DatGameComparisonInput } from '../../src/domain/services/dat-definition';
import type {
  ClassifiedContent,
  FileObservation,
  ContentMatch
} from '../../src/domain/services/inspection-evidence';

const fingerprints = [{ algorithm: 'crc32' as const, hash: 'abcdef12' }];
const game: DatGameComparisonInput = {
  id: 1,
  datId: 1,
  datName: 'Catalogue',
  name: 'Release',
  parentId: null,
  entries: [{ id: 1, filename: 'payload', fingerprints }]
};
const files: FileObservation[] = [
  {
    file: {
      id: 1,
      romId: 'rom',
      relativePath: '.',
      filename: 'payload',
      bytes: 4,
      modifiedAt: 1,
      inspectionStatus: 'inspected'
    },
    availability: 'available',
    auxiliary: false
  }
];
const payload: ClassifiedContent = {
  id: 1,
  fileId: 1,
  entryPath: 'payload',
  bytes: 4,
  fingerprints,
  auxiliary: false,
  archivedPlaylist: false
};
const matches: ContentMatch[] = [{ gameId: 1, contentId: 1, datEntryId: 1, algorithm: 'crc32' }];

test('completeness uses classified evidence rather than filename extensions', () => {
  const evaluator = new CompletenessEvaluator();
  const auxiliary = { ...payload, id: 2, entryPath: 'arbitrary', auxiliary: true };
  const context = { files, contents: [payload, auxiliary], matches };
  assert.equal(evaluator.compare(game, context).completeness.extra, 0);
  assert.equal(
    evaluator.compare(game, { ...context, contents: [payload, { ...auxiliary, auxiliary: false }] })
      .completeness.extra,
    1
  );
  assert.equal(evaluator.evaluate([game], context, { known: true, playlist: false }).status, 'probable');
  assert.equal(
    evaluator.evaluate(
      [game],
      { ...context, contents: [payload, { ...auxiliary, archivedPlaylist: true }] },
      { known: true, playlist: false }
    ).status,
    'unknown'
  );
});

test('recorded coverage preserves independent releases and uncertain evidence', () => {
  const evaluator = new CompletenessEvaluator();
  const twoEntries = { ...game, entries: [...game.entries, { ...game.entries[0], id: 2 }] };
  const first = { files, contents: [payload], matches };
  const second = { ...first, matches: [{ ...matches[0], datEntryId: 2 }] };
  const unmatched = { ...first, matches: [] };
  const pending = {
    ...unmatched,
    files: files.map((item) => ({ ...item, file: { ...item.file, inspectionStatus: 'pending' as const } }))
  };
  const unsupported = {
    ...unmatched,
    files: files.map((item) => ({
      ...item,
      file: { ...item.file, inspectionStatus: 'unsupported' as const }
    }))
  };
  const other = { ...game, id: 2 };
  assert.equal(evaluator.recordedCoverage([twoEntries], [first, second]).get(1), 'partial');
  assert.equal(evaluator.recordedCoverage([game], [pending, first]).get(1), 'complete');
  assert.equal(evaluator.recordedCoverage([other], [unmatched, pending]).get(2), 'unknown');
  assert.equal(evaluator.recordedCoverage([other], [unsupported]).get(2), 'unknown');
  assert.equal(evaluator.recordedCoverage([other], [first, unmatched]).get(2), 'missing');
  assert.equal(evaluator.recordedCoverage([{ ...game, entries: [] }], []).get(1), 'unknown');
});

test('recorded coverage handles large catalogues with shared unmatched evidence', () => {
  const evaluator = new CompletenessEvaluator();
  const games = Array.from({ length: 10000 }, (_, index) => ({ ...game, id: index + 1 }));
  const contexts = Array.from({ length: 1000 }, () => ({ files, contents: [payload], matches: [] }));
  const results = evaluator.recordedCoverage(games, contexts);
  assert.equal(results.size, games.length);
  assert.ok([...results.values()].every((status) => status === 'missing'));
});
