import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RomArtwork } from '../../src/domain/model/rom-artwork';
import { referenceCodes } from '../../src/domain/model/reference-value';

test('artwork requires a supported type and a canonical content address', () => {
  const filename = `${'a'.repeat(64)}.png`;
  assert.deepEqual({ ...new RomArtwork('logo', filename) }, { type: 'logo', filename });
  assert.throws(() => new RomArtwork('logo', '../unsafe.png'), /Invalid artwork filename/);
  assert.throws(() => new RomArtwork('invalid' as 'logo', filename), /Unsupported artwork type/);
});

test('reference selections preserve distinct known codes and reject unknown codes', () => {
  const catalogue = [{ code: 'action', name: 'Action' }];
  assert.deepEqual(referenceCodes('genres', ['action', 'action'], catalogue), ['action']);
  assert.deepEqual(referenceCodes('genres', [], catalogue), []);
  assert.throws(() => referenceCodes('genres', ['unknown'], catalogue), /Unknown genres code/);
});
