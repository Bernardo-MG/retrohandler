import { RomArtwork } from '../../src/domain/model/rom-artwork';
import { LibraryMetadataEditor } from '../../src/main/services/library/rom-metadata-editor';
import { SqliteReferenceCatalogueReader } from '../../src/main/database/repositories/reference-catalogues';
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { QueryExecutor, SqlQueryRegistry } from '../../src/main/components/sqlite';
import { SqliteRomMetadataRepository } from '../../src/main/database/repositories/rom-metadata';
import { SqliteRomArtworkRepository } from '../../src/main/database/repositories/rom-artwork';
import { SqliteRomRepository } from '../../src/main/database/repositories/rom';
import { RomMetadataService } from '../../src/main/services/library/rom-metadata-service';
import { RomArtworkService } from '../../src/main/services/library/rom-artwork-service';
import { RomMetadataEnrichment } from '../../src/main/services/library/rom-metadata-enrichment';
import { launchBoxMetadata } from '../../src/main/plugins/implementations/launchbox/launchbox-metadata';
import { Libretro } from '../../src/main/plugins/implementations/libretro/libretro';
import { HttpClient } from '../../src/main/components/http/http-client';
import type { MetadataProvider } from '../../src/main/plugins/capabilities/metadata-provider';
import type { ArtworkProvider } from '../../src/main/plugins/capabilities/artwork-provider';
import type { ProviderMetadata } from '../../src/contracts/plugins/metadata';
import type { MetadataPatch } from '../../src/contracts/rom-metadata';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';
import { createTestImageCache } from '../helpers/image-cache';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8FZgAAAABJRU5ErkJggg==',
  'base64'
);

async function withLibrary<T>(
  run: (fixture: {
    executor: QueryExecutor;
    metadata: LibraryMetadataEditor;
    artwork: SqliteRomArtworkRepository;
    romRepository: SqliteRomRepository;
  }) => T | Promise<T>
): Promise<T> {
  const database = path.resolve(__dirname, '../../src/main/database');
  const registry = new SqlQueryRegistry();
  registry.loadDirectory(path.join(database, 'queries'));
  registry.load('librarySchema', path.join(database, 'schema/library.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.transaction(() => {
      executor.executeBatch('librarySchema.create');
      executor.setUserVersion(1);
    });
    for (const [id, title, system] of [
      ['a', 'Game', 'nes'],
      ['b', 'Other', 'nes'],
      ['c', 'Game', 'snes']
    ]) {
      executor.execute(
        { sql: 'INSERT INTO roms (id, system_id, title, path, entry_name) VALUES (?, ?, ?, ?, ?)' },
        id,
        system,
        title,
        '/roms',
        `${id}.nes`
      );
    }
    return await run({
      executor,
      metadata: createMetadataEditor(executor),
      artwork: new SqliteRomArtworkRepository(executor),
      romRepository: new SqliteRomRepository(executor)
    });
  } finally {
    handle.close();
  }
}

function providerMetadata(overrides: Partial<ProviderMetadata> = {}): ProviderMetadata {
  return {
    title: 'Game',
    description: 'Imported description',
    released: '1992-03',
    developer: '',
    publisher: '',
    genre: '',
    providerSlug: null,
    genres: ['action'],
    developers: ['Studio'],
    publishers: ['Publisher'],
    ...overrides
  };
}

function provider(candidate: ProviderMetadata): MetadataProvider {
  return {
    id: 'example',
    name: 'Example',
    search: ({ query }) => [{ id: '1', title: query, released: '', slug: null }],
    getMetadata: () => candidate
  };
}

test('the initial v1 schema seeds controlled catalogues and accepts precise metadata', () =>
  withLibrary(({ executor, metadata }) => {
    const references = metadata.referenceCatalogues();
    assert.ok(references.genres.some(({ code, name }) => code === 'rpg' && name === 'Role-playing'));
    assert.ok(references.regions.some(({ code }) => code === 'WORLD'));
    assert.ok(references.languages.some(({ code }) => code === 'es'));
    assert.equal(metadata.find('a')?.description, null);
    assert.deepEqual(metadata.find('a')?.genres, []);
    assert.equal(metadata.find('missing'), null);
    assert.deepEqual(metadata.listRomIds('nes'), ['a', 'b']);
    assert.equal(
      metadata.update('a', {
        title: ' Manual title ',
        version: 'Rev A',
        releaseDate: '2000-02-29',
        maxPlayers: 4
      }).title,
      'Manual title'
    );
    assert.equal(metadata.find('a')?.releaseDate, '2000-02-29');
    assert.equal(metadata.update('a', { releaseDate: '1992' }).releaseDate, '1992');
    assert.equal(metadata.update('a', { releaseDate: '1992-04' }).releaseDate, '1992-04');
    metadata.update('a', { releaseDate: null, maxPlayers: null, description: '  ' });
    assert.equal(executor.findOne({ sql: "SELECT * FROM rom_metadata WHERE rom_id = 'a'" }), null);
    assert.equal(metadata.find('a')?.version, 'Rev A');
    assert.equal(
      executor.findRequired<{ user_version: number }>({ sql: 'PRAGMA user_version' }).user_version,
      1
    );
  }));

test('metadata updates validate all written values and roll back invalid associations', () =>
  withLibrary(({ metadata }) => {
    metadata.update('a', { title: 'Curated', description: 'Keep', genres: ['action'], regions: ['JP'] });
    const original = metadata.find('a');
    for (const patch of [
      { title: ' ' },
      { title: 'Invalid\0title' },
      { maxPlayers: 0 },
      { maxPlayers: 1.5 },
      { releaseDate: '1900-02-29' },
      { releaseDate: '2024-02-30' },
      { releaseDate: '2024-13' },
      { releaseDate: '0000' },
      { description: 'Changed', genres: ['not-a-genre'] },
      { genres: ['puzzle'], languages: ['unknown'] },
      { developers: ['New company'], publishers: [' '] },
      { provider: 'unwanted' }
    ]) {
      assert.throws(() => metadata.update('a', patch as MetadataPatch));
      assert.deepEqual(metadata.find('a'), original);
    }
    assert.throws(() => metadata.update('missing', { title: 'Missing' }), /ROM not found/);
  }));

test('company identities are normalized across roles and ROMs and unused companies are removed', () =>
  withLibrary(({ metadata, romRepository, executor }) => {
    const first = metadata.update('a', {
      genres: ['action', 'rpg', 'action'],
      regions: ['JP', 'EU'],
      languages: ['ja', 'en'],
      developers: ['École  Studio', 'E\u0301COLE STUDIO'],
      publishers: ['Publisher', 'école studio']
    });
    assert.deepEqual(first.genres, ['action', 'rpg']);
    assert.deepEqual(first.regions, ['EU', 'JP']);
    assert.deepEqual(first.languages, ['en', 'ja']);
    assert.deepEqual(first.developers, ['École Studio']);
    metadata.update('b', { publishers: ['ÉCOLE STUDIO'] });
    assert.equal(executor.findAll({ sql: 'SELECT * FROM companies' }).length, 2);
    metadata.update('a', { developers: [], publishers: [] });
    assert.equal(executor.findAll({ sql: 'SELECT * FROM companies' }).length, 1);
    assert.deepEqual(metadata.find('b')?.publishers, ['École Studio']);
    romRepository.remove(['b']);
    assert.equal(executor.findAll({ sql: 'SELECT * FROM companies' }).length, 0);
    assert.ok(metadata.referenceCatalogues().genres.length > 0);
    assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
  }));

test('association-only metadata survives scalar clearing and preserves independent roles', () =>
  withLibrary(({ metadata, executor }) => {
    metadata.update('a', {
      description: 'Text',
      genres: ['action'],
      developers: ['Studio'],
      publishers: ['Studio']
    });
    const cleared = metadata.update('a', { description: null, developers: [] });
    assert.equal(executor.findOne({ sql: "SELECT * FROM rom_metadata WHERE rom_id = 'a'" }), null);
    assert.deepEqual(cleared.genres, ['action']);
    assert.deepEqual(cleared.developers, []);
    assert.deepEqual(cleared.publishers, ['Studio']);
    const filled = metadata.update(
      'a',
      { genres: ['unknown'], developers: ['Studio'], publishers: [] },
      'fill-missing'
    );
    assert.deepEqual(filled.genres, ['action']);
    assert.deepEqual(filled.developers, ['Studio']);
    assert.deepEqual(filled.publishers, ['Studio']);
    assert.equal(executor.findAll({ sql: 'SELECT * FROM companies' }).length, 1);
  }));

test('provider selection ignores unavailable and unknown fields and fills only missing values', async () =>
  withLibrary(async ({ metadata }) => {
    metadata.update('a', {
      title: 'Curated',
      description: 'Keep',
      genres: ['puzzle'],
      maxPlayers: 2,
      regions: ['US']
    });
    const service = new RomMetadataService(metadata);
    const candidate = providerMetadata({
      title: 'Imported',
      description: '',
      released: 'bad-date',
      genres: ['action', 'unknown'],
      regions: ['unknown'],
      languages: ['en', 'unsupported'],
      maxPlayers: null
    });
    const result = await service.applyCandidate('a', provider(candidate), '1', [
      'title',
      'genres',
      'description',
      'releaseDate',
      'maxPlayers',
      'regions'
    ]);
    assert.equal(result.title, 'Imported');
    assert.equal(result.description, 'Keep');
    assert.equal(result.releaseDate, null);
    assert.equal(result.maxPlayers, 2);
    assert.deepEqual(result.genres, ['action']);
    assert.deepEqual(result.regions, ['US']);
    assert.deepEqual(result.languages, []);
    assert.deepEqual(result.developers, []);
    const filled = service.applyProvider('a', candidate, undefined, 'fill-missing');
    assert.equal(filled.title, 'Imported');
    assert.deepEqual(filled.genres, ['action']);
    assert.deepEqual(filled.languages, ['en']);
    assert.deepEqual(filled.developers, ['Studio']);
    assert.deepEqual(filled.publishers, ['Publisher']);
    assert.equal(filled.description, 'Keep');
    await assert.rejects(service.applyCandidate('a', provider(candidate), ' '), /Invalid metadata candidate/);
  }));

test('LaunchBox maps multiple values to metadata references without splitting company punctuation', () =>
  withLibrary(({ metadata }) => {
    const candidate = launchBoxMetadata({
      id: 1,
      title: 'Game',
      platform: 'NES',
      released: '1990',
      description: '',
      developer: ' Studio A; Co., Ltd. ',
      publisher: 'Publisher; Studio A',
      genre: 'Action & Adventure; Role-Playing; Platformer; Unknown label'
    });
    const service = new RomMetadataService(metadata);
    const applied = service.applyProvider('a', candidate);
    assert.deepEqual(applied.genres, ['action', 'adventure', 'platform', 'rpg']);
    assert.deepEqual(applied.developers, ['Co., Ltd.', 'Studio A']);
    assert.deepEqual(applied.publishers, ['Publisher', 'Studio A']);
    assert.equal(applied.releaseDate, '1990');
  }));

test('artwork types have independent assignments and shared cache references', () =>
  withTestDirectory('library-artwork-', async (root) =>
    withLibrary(async ({ executor, artwork, romRepository }) => {
      const cache = createTestImageCache(root);
      const service = new RomArtworkService(artwork, cache);
      const first = await cache.store(PNG);
      const second = await cache.store(Buffer.concat([PNG, Buffer.from('different')]));
      assert.equal(await service.assign('a', 'boxart', first), true);
      assert.equal(await service.assign('a', 'screenshot', first), true);
      assert.equal(await service.assign('a', 'title_screen', second), true);
      assert.equal(await service.assign('b', 'fanart', first), true);
      assert.equal(await service.assign('a', 'boxart', second, 'fill-missing'), false);
      assert.deepEqual(artwork.list('a'), [
        new RomArtwork('boxart', first),
        new RomArtwork('screenshot', first),
        new RomArtwork('title_screen', second)
      ]);
      assert.deepEqual(service.list('a'), [
        { type: 'boxart', filename: first },
        { type: 'screenshot', filename: first },
        { type: 'title_screen', filename: second }
      ]);
      assert.equal(await service.assign('a', 'boxart', second), true);
      assert.equal(service.remove('a', 'screenshot'), true);
      assert.deepEqual(artwork.getReferencedArtworkIds(), new Set([first, second]));
      assert.equal(executor.findAll({ sql: 'SELECT * FROM rom_metadata' }).length, 0);
      romRepository.remove(['b']);
      assert.deepEqual(artwork.getReferencedArtworkIds(), new Set([second]));
      assert.equal((await cache.read(first)).mime, 'image/png');
      await assert.rejects(service.assign('a', 'logo', 'a'.repeat(64) + '.png'), /Invalid cached image/);
      await assert.rejects(service.assign('a', 'logo', '../unsafe.png'), /Invalid artwork assignment/);
      assert.equal(service.list('a').length, 2);
    })
  ));

test('Libretro selects and caches catalogues by artwork type and rejects unsupported types before network access', () =>
  withTestDirectory('typed-libretro-', async (root) => {
    const urls: string[] = [];
    const cache = createTestImageCache(root);
    const libretro = new Libretro(
      cache,
      new HttpClient(async (input) => {
        const url = String(input);
        urls.push(url);
        if (url.endsWith('/.index')) {
          const suffix = url.includes('/Named_Snaps/')
            ? ' (Snap)'
            : url.includes('/Named_Titles/')
              ? ' (Title)'
              : ' (Box)';
          return new Response(`Game${suffix}.png`);
        }
        return new Response(new Uint8Array(PNG));
      })
    );
    assert.deepEqual(libretro.artworkTypes, ['boxart', 'screenshot', 'title_screen']);
    const query = { system: 'nes', query: 'Game' };
    assert.equal((await libretro.search({ ...query, type: 'screenshot' }))[0].title, 'Game (Snap)');
    assert.equal((await libretro.search({ ...query, type: 'title_screen' }))[0].title, 'Game (Title)');
    assert.equal((await libretro.search({ ...query, type: 'screenshot' }))[0].title, 'Game (Snap)');
    assert.equal((await libretro.search({ ...query, type: 'boxart' }))[0].title, 'Game (Box)');
    assert.equal(urls.filter((url) => url.endsWith('/.index')).length, 3);
    const filename = await libretro.getCover({ system: 'nes', title: 'Game', type: 'title_screen' });
    assert.match(filename ?? '', /^[a-f0-9]{64}\.png$/);
    assert.ok(urls.at(-1)?.includes('/Named_Titles/Game.png'));
    const count = urls.length;
    await assert.rejects(
      libretro.getCover({ system: 'nes', title: 'Game', type: 'logo' }),
      /Unsupported Libretro artwork type/
    );
    assert.equal(urls.length, count);
  }));

test('enrichment uses stable ROM IDs, preserves curated fields and refuses ambiguous candidates', () =>
  withTestDirectory('library-enrichment-', async (root) =>
    withLibrary(async ({ metadata, artwork }) => {
      metadata.update('a', { description: 'Custom', genres: ['puzzle'], regions: ['JP'], version: 'Rev A' });
      const cache = createTestImageCache(root);
      const filename = await cache.store(PNG);
      const art = new RomArtworkService(artwork, cache);
      const enrichment = new RomMetadataEnrichment(metadata, art);
      const lookupCalls: string[] = [];
      const meta = provider(
        providerMetadata({ description: 'Do not replace', languages: ['ja'], regions: ['US'] })
      );
      meta.search = (query) =>
        query.query === 'Game'
          ? [{ id: '1', title: 'Game', released: '', slug: null }]
          : [
              { id: '2', title: 'Other', released: '', slug: null },
              { id: '3', title: 'Other', released: '', slug: null }
            ];
      const artProvider: ArtworkProvider = {
        id: 'art',
        name: 'Art',
        artworkTypes: ['boxart', 'screenshot'],
        getCover: async (query) => {
          lookupCalls.push(`${query.title}:${query.region}:${query.revision}:${query.type}`);
          return query.title === 'Game' ? filename : null;
        },
        search: async () => []
      };
      const result = await enrichment.run('nes', {
        metadata: meta,
        artwork: artProvider,
        artworkTypes: ['boxart', 'screenshot']
      });
      assert.deepEqual(result, {
        processed: 2,
        metadataUpdated: 1,
        artworksAdded: 2,
        unresolved: 1,
        errors: 0,
        cancelled: false
      });
      assert.equal(metadata.find('a')?.description, 'Custom');
      assert.deepEqual(metadata.find('a')?.genres, ['puzzle']);
      assert.deepEqual(metadata.find('a')?.languages, ['ja']);
      assert.deepEqual(metadata.find('a')?.regions, ['JP']);
      assert.equal(metadata.find('b')?.description, null);
      assert.equal(metadata.find('c')?.description, null);
      assert.deepEqual(lookupCalls.slice(0, 2), ['Game:Japan:Rev A:boxart', 'Game:Japan:Rev A:screenshot']);
      assert.deepEqual(artwork.getReferencedArtworkIds(), new Set([filename]));
    })
  ));

test('enrichment cancellation prevents a fetched candidate from being written', () =>
  withTestDirectory('library-cancel-', async (root) =>
    withLibrary(async ({ metadata, artwork }) => {
      const service = new RomMetadataEnrichment(
        metadata,
        new RomArtworkService(artwork, createTestImageCache(root))
      );
      const signal = new AbortController();
      const meta = provider(providerMetadata());
      meta.getMetadata = () => {
        signal.abort();
        return providerMetadata();
      };
      const result = await service.run('nes', { metadata: meta, signal: signal.signal });
      assert.equal(result.cancelled, true);
      assert.equal(result.processed, 0);
      assert.equal(metadata.find('a')?.description, null);
    })
  ));

test('enrichment does not apply metadata fetched for an identity that changed during lookup', () =>
  withTestDirectory('library-identity-', async (root) =>
    withLibrary(async ({ metadata, artwork }) => {
      const service = new RomMetadataEnrichment(
        metadata,
        new RomArtworkService(artwork, createTestImageCache(root))
      );
      const meta = provider(providerMetadata());
      meta.getMetadata = () => {
        metadata.update('a', { title: 'Different title' });
        return providerMetadata();
      };
      const result = await service.run('nes', { metadata: meta });
      assert.equal(result.metadataUpdated, 0);
      assert.equal(result.unresolved, 2);
      assert.equal(metadata.find('a')?.title, 'Different title');
      assert.equal(metadata.find('a')?.description, null);
    })
  ));

test('typed provider search results can be assigned independently of the metadata record', () =>
  withTestDirectory('typed-artwork-', async (root) =>
    withLibrary(async ({ artwork, executor }) => {
      const cache = createTestImageCache(root);
      const filename = await cache.store(PNG);
      const service = new RomArtworkService(artwork, cache);
      const source: ArtworkProvider = {
        id: 'art',
        name: 'Art',
        artworkTypes: ['logo'],
        getCover: async () => filename,
        search: async () => [{ title: 'Game', artworkId: filename }]
      };
      const candidates = await service.search(source, { type: 'logo', system: 'nes', query: 'Game' });
      assert.deepEqual(candidates, [{ title: 'Game', type: 'logo', filename }]);
      await service.assign('a', candidates[0].type, candidates[0].filename);
      assert.deepEqual(service.list('a'), [{ type: 'logo', filename }]);
      assert.equal(executor.findAll({ sql: 'SELECT * FROM rom_metadata' }).length, 0);
      await assert.rejects(
        service.search(source, { type: 'boxart', system: 'nes', query: 'Game' }),
        /Unsupported artwork type/
      );
    })
  ));

function createMetadataEditor(
  executor: ConstructorParameters<typeof SqliteRomMetadataRepository>[0]
): LibraryMetadataEditor {
  const references = new SqliteReferenceCatalogueReader(executor);
  const repository = new SqliteRomMetadataRepository(executor, undefined, references);
  return new LibraryMetadataEditor(repository, repository, references);
}
