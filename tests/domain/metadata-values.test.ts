import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RomMetadataFields, MetadataPatch, MetadataUpdateMode } from '../../src/contracts/rom-metadata';
import { resolveMetadataScalars, shouldUpdateMetadata } from '../../src/domain/services/metadata-values';

import { validateMetadataUpdate } from '../../src/contracts/rom-metadata';
import { Rom } from '../../src/domain/model/rom';
import { Company } from '../../src/domain/model/company';
import { RomMetadata } from '../../src/domain/model/rom-metadata';

const current: RomMetadataFields = {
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

function rom(): Rom {
  return new Rom({
    id: 'a',
    gameId: null,
    systemId: 'nes',
    title: current.title,
    version: current.version,
    path: '/roms',
    entryName: 'game.nes'
  });
}

test('fill-missing preserves existing values and normalizes new metadata', () => {
  assert.deepEqual(
    resolveMetadataScalars(
      rom(),
      current,
      { title: 'Other', description: 'Other', version: ' 1.0 ', releaseDate: '2000-02-29', maxPlayers: 2 },
      'fill-missing'
    ),
    { title: 'Original', description: 'Existing', version: '1.0', releaseDate: '2000-02-29', maxPlayers: 2 }
  );
});

test('replacement supports clearing optional values but rejects invalid scalars', () => {
  assert.equal(resolveMetadataScalars(rom(), current, { description: ' ' }, 'replace').description, null);
  assert.throws(() => resolveMetadataScalars(rom(), current, { title: ' ' }, 'replace'), /ROM title/);
  assert.throws(
    () => resolveMetadataScalars(rom(), current, { releaseDate: '1900-02-29' }, 'replace'),
    /release date/
  );
  assert.throws(
    () => resolveMetadataScalars(rom(), current, { maxPlayers: 0 }, 'replace'),
    /positive integer/
  );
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

test('ROM state changes are atomic and snapshots cannot mutate the model', () => {
  const release = rom();
  assert.throws(() => release.updateTitleAndVersion('New', 'bad\0version'), /Invalid metadata/);
  assert.equal(release.toData().title, 'Original');
  release.updateTitleAndVersion(' New ', ' 2 ');
  const snapshot = release.toData();
  snapshot.title = '';
  assert.equal(release.toData().title, 'New');
  assert.equal(release.toData().version, '2');
});

test('company construction preserves normalized display names and comparison keys', () => {
  const company = new Company(null, '  ＡＣＭＥ  Games ');
  assert.equal(company.name, 'ACME Games');
  assert.equal(company.key, new Company(1, 'acme games').key);
  assert.throws(() => new Company(null, ' '), /Company name/);
});

test('metadata construction rejects invalid values and preserves date precision', () => {
  const metadata = new RomMetadata({ description: ' ', releaseDate: '2000-02', maxPlayers: 2 });
  assert.deepEqual(metadata.toData(), { description: null, releaseDate: '2000-02', maxPlayers: 2 });
  assert.throws(() => new RomMetadata({ ...metadata.toData(), releaseDate: '1900-02-29' }), /release date/);
  assert.throws(() => new RomMetadata({ ...metadata.toData(), maxPlayers: 0 }), /positive integer/);
});

test('metadata policy distinguishes omission, explicit clearing and missing associations', () => {
  assert.equal(shouldUpdateMetadata(undefined, true, 'replace'), false);
  assert.equal(shouldUpdateMetadata(undefined, true, 'fill-missing'), false);
  assert.equal(shouldUpdateMetadata(null, false, 'replace'), true);
  assert.equal(shouldUpdateMetadata([], false, 'replace'), true);
  assert.equal(shouldUpdateMetadata(['action'], false, 'fill-missing'), false);
  assert.equal(shouldUpdateMetadata(['action'], true, 'fill-missing'), true);
});

test('company selections preserve first normalized names and keep roles independent', () => {
  const developers = Company.selection([' ＡＣＭＥ Games ', 'acme games', 'Other'], 'developers');
  const publishers = Company.selection(['ACME Games'], 'publishers');
  assert.deepEqual(
    developers.map(({ name }) => name),
    ['ACME Games', 'Other']
  );
  assert.equal(developers[0].key, publishers[0].key);
  assert.deepEqual(Company.selection([], 'developers'), []);
  assert.throws(() => Company.selection(['Valid', ' '], 'publishers'), /Company name/);
  assert.throws(() => Company.selection(null as unknown as string[], 'developers'), /Invalid developers/);
});
