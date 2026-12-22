import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  CollectionMetadataFields,
  MetadataPatch,
  MetadataUpdateMode
} from '../../src/domain/model/rom-metadata';
import { resolveMetadataScalars, validateMetadataUpdate } from '../../src/domain/services/metadata-values';

const current: CollectionMetadataFields = {
  title: 'Original',
  version: null,
  description: 'Existing',
  releaseDate: null,
  maxPlayers: null,
  genres: [],
  regions: [],
  languages: [],
  developers: [],
  publishers: []
};

test('fill-missing preserves existing values and normalizes new metadata', () => {
  assert.deepEqual(
    resolveMetadataScalars(
      current,
      { title: 'Other', description: 'Other', version: ' 1.0 ', releaseDate: '2000-02-29', maxPlayers: 2 },
      'fill-missing'
    ),
    { title: 'Original', description: 'Existing', version: '1.0', releaseDate: '2000-02-29', maxPlayers: 2 }
  );
});

test('replacement supports clearing optional values but rejects invalid scalars', () => {
  assert.equal(resolveMetadataScalars(current, { description: ' ' }, 'replace').description, null);
  assert.throws(() => resolveMetadataScalars(current, { title: ' ' }, 'replace'), /ROM title/);
  assert.throws(
    () => resolveMetadataScalars(current, { releaseDate: '1900-02-29' }, 'replace'),
    /release date/
  );
  assert.throws(() => resolveMetadataScalars(current, { maxPlayers: 0 }, 'replace'), /positive integer/);
});

test('metadata updates reject unknown fields and modes', () => {
  assert.doesNotThrow(() => validateMetadataUpdate({ title: 'New' }, 'replace'));
  assert.throws(
    () => validateMetadataUpdate({ provider: 'x' } as MetadataPatch, 'replace'),
    /Unknown metadata/
  );
  assert.throws(
    () => validateMetadataUpdate({}, 'other' as MetadataUpdateMode),
    /Invalid metadata update mode/
  );
});
