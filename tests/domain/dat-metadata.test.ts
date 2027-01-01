import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReferenceCatalogues } from '../../src/domain/model/reference-catalogues';
import {
  agreedDatMetadata,
  metadataFromDatGame,
  metadataFromDatName
} from '../../src/domain/services/dat-metadata';

const catalogues: ReferenceCatalogues = {
  regions: [
    { code: 'US', name: 'USA' },
    { code: 'JP', name: 'Japan' },
    { code: 'EU', name: 'Europe' },
    { code: 'WORLD', name: 'World' },
    { code: 'DE', name: 'Germany' },
    { code: 'FR', name: 'France' },
    { code: 'GB', name: 'UK' },
    { code: 'CN', name: 'China' }
  ],
  languages: [
    { code: 'en', name: 'English' },
    { code: 'fr', name: 'French' },
    { code: 'de', name: 'German' },
    { code: 'ja', name: 'Japanese' },
    { code: 'uk', name: 'Ukrainian' },
    { code: 'eu', name: 'Basque' },
    { code: 'zh', name: 'Chinese' }
  ],
  genres: [{ code: 'ACTION', name: 'Action' }]
};

test('No-Intro and Redump names extract region, language and revision without losing title parentheses', () => {
  assert.deepEqual(metadataFromDatName('Game (Subtitle) (USA, Japan) (En,Fr,De) (Rev 1)', catalogues), {
    title: 'Game (Subtitle)',
    regions: ['JP', 'US'],
    languages: ['de', 'en', 'fr'],
    version: 'Rev 1'
  });
  assert.deepEqual(metadataFromDatName('Game (Europe) (En,Fr) (Disc 1)', catalogues), {
    title: 'Game',
    regions: ['EU'],
    languages: ['en', 'fr']
  });
  assert.deepEqual(metadataFromDatName('Game (World) (Zh-Hans-CN,En-US,Uk,Eu)', catalogues), {
    title: 'Game',
    regions: ['WORLD'],
    languages: ['en', 'eu', 'uk', 'zh']
  });
  assert.deepEqual(metadataFromDatName('Game (UK) (M3)', catalogues), { title: 'Game', regions: ['GB'] });
});

test('TOSEC names support adjacent tags, publisher, version and partial release date', () => {
  assert.deepEqual(metadataFromDatName('Game v1.2 (1991-04-xx)(Acme)(DE-FR)(en-fr)[!]', catalogues), {
    title: 'Game',
    version: 'v1.2',
    releaseDate: '1991-04',
    publishers: ['Acme'],
    regions: ['DE', 'FR'],
    languages: ['en', 'fr']
  });
  assert.deepEqual(metadataFromDatName('Game (xxxx)(-)(US)(en)', catalogues), {
    title: 'Game',
    regions: ['US'],
    languages: ['en']
  });
  assert.deepEqual(metadataFromDatName('Game (1999-02-29)(-)(JP)', catalogues), {
    title: 'Game',
    regions: ['JP']
  });
});

test('a publisher is inferred only from a recognizable TOSEC date/publisher convention', () => {
  assert.deepEqual(metadataFromDatName('Game (1990) (Subtitle)', catalogues), {
    title: 'Game (1990) (Subtitle)'
  });
  assert.deepEqual(metadataFromDatName('Game (1990) (Acme) (US)', catalogues, 'TOSEC - Games'), {
    title: 'Game',
    releaseDate: '1990',
    publishers: ['Acme'],
    regions: ['US']
  });
});

test('unrecognized tags, language counts and incomplete code lists do not manufacture metadata', () => {
  assert.deepEqual(metadataFromDatName('Game (Subtitle)', catalogues), { title: 'Game (Subtitle)' });
  assert.deepEqual(metadataFromDatName('Game (Japan) (M3) (En,Zz) (XX-YY)', catalogues), {
    title: 'Game',
    regions: ['JP']
  });
  assert.deepEqual(metadataFromDatName('Game (Rev 1) (Rev 2)', catalogues), { title: 'Game' });
  assert.deepEqual(metadataFromDatName('Game (Japan)', catalogues), { title: 'Game', regions: ['JP'] });
  assert.deepEqual(metadataFromDatName('x'.repeat(8193), catalogues), {});
});

test('structured DAT fields override filename tags and use only supported catalogue codes', () => {
  const game = {
    name: 'Game (USA) (En) (Rev 1)',
    metadata: {
      title: 'Explicit title',
      description: 'Logiqx display name',
      synopsis: 'A game synopsis',
      version: '2.0',
      releasedate: '2000-02-29',
      year: '1999',
      region: 'Japan',
      language: 'French; German',
      publisher: 'Publisher',
      developer: 'Developer',
      genre: 'Action',
      players: '2',
      unknown: 'Ignored'
    }
  };
  assert.deepEqual(metadataFromDatGame(game, catalogues), {
    title: 'Explicit title',
    description: 'A game synopsis',
    version: '2.0',
    releaseDate: '2000-02-29',
    regions: ['JP'],
    languages: ['de', 'fr'],
    publishers: ['Publisher'],
    developers: ['Developer'],
    genres: ['ACTION'],
    maxPlayers: 2
  });
  assert.deepEqual(
    metadataFromDatGame(
      {
        name: 'Game (USA) (En)',
        metadata: {
          description: 'Display title (USA)',
          region: 'Unknown',
          language: 'Unknown',
          releasedate: '2001-02-29',
          year: '2001',
          genre: 'Other',
          players: '0'
        }
      },
      catalogues
    ),
    { title: 'Display title', regions: ['US'], languages: ['en'], releaseDate: '2001' }
  );
});

test('metadata consensus is field-specific and independent of match order', () => {
  const games = [
    { name: 'Game (USA) (Fr,En) (Rev 1)' },
    { name: 'Game (Japan) (En,Fr) (Rev 2)' },
    { name: 'Game (World) (Fr,En)' }
  ];
  const expected = { title: 'Game', languages: ['en', 'fr'] };
  assert.deepEqual(agreedDatMetadata(games, catalogues), expected);
  assert.deepEqual(agreedDatMetadata([...games].reverse(), catalogues), expected);
  assert.deepEqual(agreedDatMetadata([], catalogues), {});
  assert.deepEqual(agreedDatMetadata([{ name: 'Game (USA)' }, { name: 'Game' }], catalogues), {
    title: 'Game'
  });
});
