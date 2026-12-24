import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  MetadataValues,
  MetadataPatch,
  MetadataUpdateMode
} from '../../src/domain/services/metadata-update-data';
import { resolveMetadataUpdate, shouldUpdateMetadata } from '../../src/domain/services/metadata-values';

import { validateMetadataUpdate } from '../../src/domain/services/metadata-values';
import { Rom } from '../../src/domain/model/rom';
import { Company } from '../../src/domain/model/company';
import { RomMetadata } from '../../src/domain/model/rom-metadata';

const catalogues = { genres: [{ code: 'action', name: 'Action' }], regions: [], languages: [] };

const current: MetadataValues = {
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
    resolveMetadataUpdate(
      rom(),
      current,
      { title: 'Other', description: 'Other', version: ' 1.0 ', releaseDate: '2000-02-29', maxPlayers: 2 },
      'fill-missing',
      catalogues
    ).values,
    { ...current, version: '1.0', releaseDate: '2000-02-29', maxPlayers: 2 }
  );
});

test('replacement supports clearing optional values but rejects invalid scalars', () => {
  assert.equal(
    resolveMetadataUpdate(rom(), current, { description: ' ' }, 'replace', catalogues).values.description,
    null
  );
  assert.throws(
    () => resolveMetadataUpdate(rom(), current, { title: ' ' }, 'replace', catalogues),
    /ROM title/
  );
  assert.throws(
    () => resolveMetadataUpdate(rom(), current, { releaseDate: '1900-02-29' }, 'replace', catalogues),
    /release date/
  );
  assert.throws(
    () => resolveMetadataUpdate(rom(), current, { maxPlayers: 0 }, 'replace', catalogues),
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
  const metadata = new RomMetadata(
    { ...current, description: ' ', releaseDate: '2000-02', maxPlayers: 2 },
    catalogues
  );
  assert.deepEqual(metadata.toData(), {
    description: null,
    releaseDate: '2000-02',
    maxPlayers: 2,
    genres: [],
    regions: [],
    languages: [],
    developers: [],
    publishers: []
  });
  assert.throws(
    () => new RomMetadata({ ...metadata.toData(), releaseDate: '1900-02-29' }, catalogues),
    /release date/
  );
  assert.throws(
    () => new RomMetadata({ ...metadata.toData(), maxPlayers: 0 }, catalogues),
    /positive integer/
  );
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

test('metadata owns independent validated associations and detached snapshots', () => {
  const input = ['action', 'action'];
  const metadata = new RomMetadata(
    { ...current, genres: input, developers: [' Studio ', 'studio'], publishers: ['Studio'] },
    catalogues
  );
  input.push('unknown');
  const snapshot = metadata.toData();
  assert.deepEqual(snapshot.genres, ['action']);
  assert.deepEqual(snapshot.developers, ['Studio']);
  assert.deepEqual(snapshot.publishers, ['Studio']);
  (snapshot.genres as string[]).push('unknown');
  assert.deepEqual(metadata.toData().genres, ['action']);
  assert.throws(() => new RomMetadata({ ...current, genres: ['unknown'] }, catalogues), /Unknown genres/);
});
test('metadata updates select only applicable associations and validate before changing ROM identity', () => {
  const release = rom();
  const existing = { ...current, genres: ['action'], developers: ['Studio'] };
  const result = resolveMetadataUpdate(
    release,
    existing,
    { genres: ['unknown'], developers: [], publishers: [' Publisher '] },
    'fill-missing',
    catalogues
  );
  assert.deepEqual(result.associations, { publishers: ['Publisher'] });
  assert.deepEqual(result.values.genres, ['action']);
  assert.deepEqual(result.values.developers, ['Studio']);
  assert.deepEqual(
    resolveMetadataUpdate(release, existing, { developers: [] }, 'replace', catalogues).associations,
    { developers: [] }
  );
  assert.throws(
    () =>
      resolveMetadataUpdate(release, existing, { title: 'New', genres: ['unknown'] }, 'replace', catalogues),
    /Unknown genres/
  );
  assert.equal(release.toData().title, current.title);
});
