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
