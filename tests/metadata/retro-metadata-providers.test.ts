import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/database/sql/types';
import { openTestRepositories } from '../helpers/database';
import { LibretroProvider } from '../../src/main/plugins/implementations/libretro/libretro-provider';
import { LibretroClient } from '../../src/main/plugins/implementations/libretro/libretro-client';
import { LibretroTitleMatcher } from '../../src/main/plugins/implementations/libretro/libretro-title-matcher';
import { LibretroPlatformResolver } from '../../src/main/plugins/implementations/libretro/libretro-platform-resolver';
import { LibretroCatalogue } from '../../src/main/plugins/implementations/libretro/libretro-catalogue';
import {
  collectBoxartNames,
  parseBoxartIndex
} from '../../src/main/plugins/implementations/libretro/libretro-index-parser';
import type { ArtworkProvider, MetadataCatalogueManager } from '../../src/main/plugins/capabilities';
import type { LaunchBoxRepository } from '../../src/main/contracts/persistence';
import { channels } from '../../src/ipc-channels';
import type { GameMetadata } from '../../src/contracts/metadata';
import { metadataIpc } from '../helpers/metadata-ipc';
import { registryOf } from '../helpers/registry';
import { LaunchBoxProvider } from '../../src/main/plugins/implementations/launchbox/launchbox-provider';
import { ZipArchiveReader } from '../../src/main/components/archives';
import { MAX_LAUNCHBOX_ARCHIVE_BYTES } from '../../src/main/plugins/implementations/launchbox/launchbox-catalogue';
import { MAX_LAUNCHBOX_XML_BYTES } from '../../src/main/plugins/implementations/launchbox/launchbox-xml-reader';
import { HttpClient } from '../../src/main/components/http/http-client';
import { createTestImageCache } from '../helpers/image-cache';

function createProvider(root: string, request: typeof fetch): LibretroProvider {
  return new LibretroProvider(createTestImageCache(root), new LibretroClient(new HttpClient(request)));
}

function launchBoxProvider(repository: LaunchBoxRepository): LaunchBoxProvider {
  return new LaunchBoxProvider(
    repository,
    new ZipArchiveReader({
      maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
      maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
    }),
    new HttpClient(async () => {
      throw new Error('Manual imports must not request the network.');
    })
  );
}

const importControl = { signal: new AbortController().signal, reportProgress: () => {} };

function adapter(file: string): DatabaseHandle {
  const db = new DatabaseSync(file);
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql) as Statement,
    transaction: (fn) => () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: () => db.close()
  };
}
const sample = (id: number, name: string, platform = 'Nintendo Entertainment System') =>
  `<Game><DatabaseID>${id}</DatabaseID><Name>${name}</Name><Platform>${platform}</Platform><ReleaseDate>1992-03-01T00:00:00</ReleaseDate><Overview>Good &amp; old</Overview><Developer>Studio</Developer><Publisher>Publisher</Publisher><Genre>Action</Genre></Game>`;

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8FZgAAAABJRU5ErkJggg==',
  'base64'
);

test('LaunchBox import is searchable offline, persists and protects existing metadata', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-'));
  try {
    const file = path.join(dir, 'Metadata.xml');
    await writeFile(
      file,
      '<LaunchBox>' +
        sample(17, 'A &amp; B') +
        sample(18, 'A &amp; Better', 'Super Nintendo Entertainment System') +
        '</LaunchBox>'
    );
    const dbfile = path.join(dir, 'library.sqlite');
    const store = openTestRepositories(dbfile, adapter);
    store.collections.saveScan({
      source: '/games',
      scannedAt: '2026-01-01',
      ignored: 0,
      games: [
        {
          id: '1',
          name: 'Local game',
          system: 'Nintendo Entertainment System',
          relativePath: 'a.nes',
          extension: '.nes',
          bytes: 1
        }
      ]
    });
    store.metadata.saveMetadata('/games', 'a.nes', {
      title: 'Manual title',
      description: 'Custom',
      released: '1991',
      developer: '',
      publisher: '',
      genre: '',
      provider: 'manual',
      providerId: null,
      providerSlug: null,
      artworkId: null,
      systemOverride: 'Super Nintendo'
    });
    assert.deepEqual(await launchBoxProvider(store.launchBox).importFile(file, importControl), { count: 2 });
    assert.equal(store.launchBox.searchLaunchBox('A & B', 'Nintendo Entertainment System')[0].id, 17);
    assert.equal(store.launchBox.getLaunchBoxGame(17)?.description, 'Good & old');
    assert.equal(
      store.roms.queryLibrary({
        source: '/games',
        search: '',
        system: null,
        sort: 'name',
        descending: false,
        offset: 0,
        limit: 10
      }).items[0].metadata?.title,
      'Manual title'
    );
    store.database.close();
    const reopened = openTestRepositories(dbfile, adapter);
    assert.equal(reopened.launchBox.searchLaunchBox('A &', 'Super Nintendo Entertainment System').length, 2);
    reopened.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('malformed import never replaces an existing LaunchBox catalogue', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-'));
  try {
    const file = path.join(dir, 'catalogue.xml'),
      store = openTestRepositories(path.join(dir, 'library.sqlite'), adapter);
    await writeFile(file, sample(1, 'Existing'));
    const provider = launchBoxProvider(store.launchBox);
    assert.deepEqual(await provider.importFile(file, importControl), { count: 1 });
    await writeFile(file, '<!DOCTYPE foo [<!ENTITY x "bad">]>' + sample(2, 'New'));
    await assert.rejects(provider.importFile(file, importControl), /entities/);
    assert.equal(store.launchBox.getLaunchBoxGame(1)?.title, 'Existing');
    assert.equal(store.launchBox.getLaunchBoxGame(2), null);
    // A valid record before a malformed closing tag must not publish a partial catalogue.
    const partial = ('<LaunchBox>' + sample(2, 'New')).padEnd(64 * 1024, ' ');
    await writeFile(file, partial + '</WrongRoot>');
    await assert.rejects(provider.importFile(file, importControl), /Malformed/);
    assert.equal(store.launchBox.getLaunchBoxGame(1)?.title, 'Existing');
    assert.equal(store.launchBox.getLaunchBoxGame(2), null);
    store.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Libretro cover is platform-restricted, cached, and returns null on 404', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-'));
  try {
    const urls: string[] = [];
    const mocked: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    };
    const id = await createProvider(dir, mocked).findCover({
      system: 'Nintendo Entertainment System',
      names: ['A & B (USA).zip']
    });
    assert.match(id ?? '', /^[a-f0-9]{64}\.png$/);
    assert.ok(
      urls[0].startsWith(
        'https://thumbnails.libretro.com/Nintendo%20-%20Nintendo%20Entertainment%20System/Named_Boxarts/'
      )
    );
    assert.ok(urls[0].includes('A%20_%20B'));
    assert.equal((await createTestImageCache(dir).read(id!)).mime, 'image/png');
    assert.equal(new LibretroTitleMatcher().candidates(['Game (USA).zip'])[0], 'Game (USA)');
    assert.ok(new LibretroTitleMatcher().candidates(['Game (USA).zip']).includes('Game'));
    await assert.rejects(
      createProvider(dir, mocked).findCover({ system: 'Unmapped System', names: ['Game'] }),
      /No Libretro/
    );
    const missing = await createProvider(dir, async () => new Response(null, { status: 404 })).findCover({
      system: 'Super Nintendo',
      names: ['Missing']
    });
    assert.equal(missing, null);
    await assert.rejects(
      createProvider(dir, async () => new Response('not an image')).findCover({
        system: 'Super Nintendo',
        names: ['Bad']
      }),
      /supported image/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Libretro accepts catalogue IDs, names and platform mappings and preserves exact regional game matches', async () => {
  assert.equal(LibretroPlatformResolver.resolve('SNES'), 'Nintendo - Super Nintendo Entertainment System');
  assert.equal(LibretroPlatformResolver.resolve('nes'), 'Nintendo - Nintendo Entertainment System');
  assert.equal(
    LibretroPlatformResolver.resolve('Nintendo - Super Nintendo Entertainment System'),
    'Nintendo - Super Nintendo Entertainment System'
  );
  assert.equal(LibretroPlatformResolver.resolve('Mega Drive / Genesis'), 'Sega - Mega Drive - Genesis');
  assert.equal(LibretroPlatformResolver.resolve('Needs identification'), null);
  const candidates = new LibretroTitleMatcher().candidates(['Alien 3 (Europe).zip', 'Alien 3']);
  assert.equal(candidates[0], 'Alien 3 (Europe)');
  assert.ok(candidates.includes('Alien 3 (USA, Europe)'));
  assert.ok(candidates.includes('Alien 3 (USA)'));
  assert.ok(candidates.length <= 24);
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-alias-'));
  try {
    const requested: string[] = [];
    const request: typeof fetch = async (url) => {
      requested.push(String(url));
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    };
    const cover = await createProvider(root, request).findCover({
      system: 'SNES',
      names: ['Alien 3 (Europe).zip']
    });
    assert.ok(cover);
    assert.match(requested[0], /Nintendo%20-%20Super%20Nintendo%20Entertainment%20System/);
    assert.match(requested[0], /Alien%203%20\(Europe\)\.png/);
    assert.equal(requested.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Libretro retries region-qualified filename variants after exact 404', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-regions-'));
  try {
    const urls: string[] = [];
    const request: typeof fetch = async (url) => {
      const value = String(url);
      urls.push(value);
      return value.includes('Alien%203%20(USA%2C%20Europe).png')
        ? new Response(png, { status: 200, headers: { 'content-type': 'image/png' } })
        : new Response(null, { status: 404 });
    };
    const found = await createProvider(root, request).findCover({
      system: 'Game Boy',
      names: ['Alien 3 (Europe).zip']
    });
    assert.ok(found);
    assert.ok(urls[0].includes('Alien%203%20(Europe).png'));
    assert.ok(urls.some((url) => url.includes('Alien%203%20(USA%2C%20Europe).png')));
    assert.ok(urls.length <= 24);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// Patch 008.5: catalogue-based manual cover choice, without inventing filenames.
test('Libretro catalogue finds alternate Alien 3 NES naming and ignores unrelated sequels', async () => {
  const files = parseBoxartIndex(
    'Alien 3 (1993)(LJN)(EU).png\nAlien 3 (USA).png\nAlien 2 (USA).png\nAlien 3D (USA).png\n'
  );
  assert.deepEqual(new LibretroTitleMatcher().match(files, { title: 'Alien 3', region: 'europe' }), [
    'Alien 3 (1993)(LJN)(EU).png',
    'Alien 3 (USA).png'
  ]);
  assert.deepEqual(
    parseBoxartIndex('<a href="Alien%203%20%28Europe%29.png">art</a><a href="../bad.png">bad</a>'),
    ['Alien 3 (Europe).png']
  );
});

test('Libretro boxart collection deduplicates names and rejects unsafe or oversized entries', () => {
  const raw = ['Game.png', 'Game.png', 'Game.PNG', '../bad.png', 'folder\\bad.png', 'Game%20Name.png'];
  assert.deepEqual(collectBoxartNames(raw), ['Game.png', 'Game.PNG']);
  assert.deepEqual(
    collectBoxartNames(['Game%20Name.png', 'Game Name.png', 'folder%2Fbad.png', '%ZZ.png'], true),
    ['Game Name.png']
  );
  assert.deepEqual(collectBoxartNames(['x'.repeat(221) + '.png', 'Game.jpg']), []);
  function* names(): Generator<string> {
    for (let index = 0; index < 80001; index++) {
      yield `${index}.png`;
    }
  }
  const bounded = collectBoxartNames(names());
  assert.equal(bounded.length, 80000);
  assert.equal(bounded.at(-1), '79999.png');
});

test('Libretro search returns cached image previews and skips unavailable catalogue entries', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-search-'));
  try {
    const urls: string[] = [];
    const request: typeof fetch = async (url) => {
      const raw = String(url);
      urls.push(raw);
      if (raw.endsWith('/.index'))
        return new Response('Alien 3 (Europe).png\nAlien 3 (1993)(LJN)(EU).png\nOther game.png\n');
      if (raw.includes('Alien%203%20(Europe)')) return new Response(null, { status: 404 });
      if (raw.includes('Alien%203%20%28Europe%29')) return new Response(null, { status: 404 });
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    };
    const covers = await createProvider(dir, request).searchCovers({
      system: 'NES',
      query: 'Alien 3',
      region: 'europe'
    });
    assert.equal(covers.length, 1);
    assert.equal(covers[0].title, 'Alien 3 (1993)(LJN)(EU)');
    assert.equal((await createTestImageCache(dir).read(covers[0].artworkId)).mime, 'image/png');
    // The primary thumbnail host and official GitHub mirror are both allowed.
    const primary =
      'https://thumbnails.libretro.com/Nintendo%20-%20Nintendo%20Entertainment%20System/Named_Boxarts/';
    const mirror =
      'https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Nintendo_Entertainment_System/master/Named_Boxarts/';
    const missing = encodeURIComponent('Alien 3 (Europe).png');
    const available = encodeURIComponent('Alien 3 (1993)(LJN)(EU).png');
    assert.equal(urls[0], primary + '.index');
    assert.deepEqual(urls.slice(1).sort(), [primary + missing, mirror + missing, primary + available].sort());
    assert.ok(urls.indexOf(primary + missing) < urls.indexOf(mirror + missing));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Libretro cover search skips invalid images but reports cache storage failures', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-cache-'));
  try {
    const query = { system: 'NES', query: 'Game', region: 'usa' as const };
    const catalogue = 'Game (USA).png\n';
    const invalid: typeof fetch = async (url) =>
      String(url).endsWith('/.index') ? new Response(catalogue) : new Response('invalid image');
    assert.deepEqual(await createProvider(dir, invalid).searchCovers(query), []);

    const failure = new Error('Cache write failed.');
    const request: typeof fetch = async (url) =>
      String(url).endsWith('/.index') ? new Response(catalogue) : new Response(png);
    const provider = new LibretroProvider(
      {
        maxImageBytes: 1024,
        store: async () => {
          throw failure;
        }
      },
      new LibretroClient(new HttpClient(request))
    );
    await assert.rejects(provider.searchCovers(query), (error) => error === failure);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('PS2 aliases resolve to PlayStation 2 and inherited object keys are not platform names', () => {
  assert.equal(LibretroPlatformResolver.resolve('ps2'), 'Sony - PlayStation 2');
  assert.equal(LibretroPlatformResolver.resolve('PlayStation 2'), 'Sony - PlayStation 2');
  assert.equal(LibretroPlatformResolver.resolve('constructor'), null);
});

test('Libretro catalogue instances isolate injected clients and expire after one hour', async () => {
  let firstRequests = 0;
  let secondRequests = 0;
  let now = 0;
  const first = new LibretroCatalogue(
    new LibretroClient(
      new HttpClient(async () => {
        firstRequests++;
        return new Response('First Game.png\n');
      })
    ),
    () => now
  );
  const second = new LibretroCatalogue(
    new LibretroClient(
      new HttpClient(async () => {
        secondRequests++;
        return new Response('Second Game.png\n');
      })
    ),
    () => now
  );
  const platform = 'Nintendo - Nintendo Entertainment System';
  assert.deepEqual(await first.getBoxartNames(platform), ['First Game.png']);
  assert.deepEqual(await second.getBoxartNames(platform), ['Second Game.png']);
  assert.deepEqual(await first.getBoxartNames(platform), ['First Game.png']);
  assert.equal(firstRequests, 1);
  assert.equal(secondRequests, 1);
  now = 60 * 60 * 1000 - 1;
  assert.deepEqual(await first.getBoxartNames(platform), ['First Game.png']);
  assert.equal(firstRequests, 1);
  now++;
  assert.deepEqual(await first.getBoxartNames(platform), ['First Game.png']);
  assert.equal(firstRequests, 2);
  assert.equal(secondRequests, 1);
});

test('Libretro uses the official GitHub tree fallback when both index endpoints fail', async () => {
  const requests: string[] = [];
  const sha = 'a'.repeat(40);
  const client = new LibretroClient(
    new HttpClient(async (url) => {
      const address = String(url);
      requests.push(address);
      if (address.endsWith('/git/trees/master')) {
        return new Response(JSON.stringify({ tree: [{ path: 'Named_Boxarts', type: 'tree', sha }] }));
      }
      if (address.endsWith(`/git/trees/${sha}`)) {
        return new Response(
          JSON.stringify({
            tree: [{ path: 'Game.png', type: 'blob' }, { path: '../bad.png', type: 'blob' }, null]
          })
        );
      }
      return new Response(null, { status: 404 });
    })
  );
  const catalogue = new LibretroCatalogue(client);
  assert.deepEqual(await catalogue.getBoxartNames('Nintendo - Game Boy'), ['Game.png']);
  assert.equal(requests.length, 4);
  assert.ok(requests[0].endsWith('/Named_Boxarts/.index'));
  assert.ok(requests[1].endsWith('/Named_Boxarts/'));
  assert.ok(requests[2].startsWith('https://api.github.com/repos/libretro-thumbnails/'));
});

test('metadata IPC applies a LaunchBox candidate while retaining artwork and the system override', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-metadata-ipc-'));
  const repositories = openTestRepositories(path.join(root, 'library.sqlite'), adapter);
  try {
    repositories.collections.saveScan({
      source: '/games',
      scannedAt: '2026-01-01',
      ignored: 0,
      games: [{ id: '1', name: 'Local', system: 'NES', relativePath: 'a.nes', extension: '.nes', bytes: 1 }]
    });
    const artworkId = 'a'.repeat(64) + '.png';
    repositories.metadata.saveMetadata('/games', 'a.nes', {
      title: 'Manual',
      description: '',
      released: '',
      developer: '',
      publisher: '',
      genre: '',
      provider: 'manual',
      providerId: null,
      providerSlug: null,
      artworkId,
      systemOverride: 'Super Nintendo'
    });
    const filename = path.join(root, 'Metadata.xml');
    await writeFile(filename, sample(17, 'Imported title'));
    const provider = new LaunchBoxProvider(
      repositories.launchBox,
      new ZipArchiveReader({
        maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
        maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
      })
    );
    const catalogues = registryOf<MetadataCatalogueManager>(provider);
    const providers = registryOf(provider);
    assert.equal(catalogues.require('launchbox'), providers.require('launchbox'));
    await catalogues.require('launchbox').importFile(filename, {
      signal: new AbortController().signal,
      reportProgress: () => {}
    });
    const invoke = metadataIpc({
      metadataProviders: providers,
      repository: repositories.metadata,
      artwork: registryOf<ArtworkProvider>()
    });
    assert.equal(
      (await providers.require('launchbox').search({ query: 'Imported', system: 'NES' }))[0].id,
      '17'
    );
    const target = { source: '/games', relativePath: 'a.nes' };
    const applied = await invoke<GameMetadata>(channels.applyMetadataCandidate, 'launchbox', target, '17');
    assert.equal(applied.title, 'Imported title');
    assert.equal(applied.provider, 'launchbox');
    assert.equal(applied.providerId, '17');
    assert.equal(applied.artworkId, artworkId);
    assert.equal(applied.systemOverride, 'Super Nintendo');
    await assert.rejects(invoke(channels.applyMetadataCandidate, 'launchbox', target, '999'), /not found/);
    await assert.rejects(invoke(channels.applyMetadataCandidate, 'launchbox', target, '1e1'), /not found/);
    await assert.rejects(
      invoke(channels.applyMetadataCandidate, 'missing', target, '17'),
      /Unknown metadata provider/
    );
  } finally {
    repositories.database.close();
    await rm(root, { recursive: true, force: true });
  }
});
