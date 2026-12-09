import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogueProgress } from '../../src/contracts/plugins/metadata-catalogue';
import { Registry } from '../../src/main/components/registry';
import type {
  CatalogueOperationControl,
  MetadataCatalogueManager,
  MetadataProvider
} from '../../src/main/plugins/capabilities';
import { ZipArchiveReader } from '../../src/main/components/archives';
import { createArchiveFixture } from '../helpers/archive-fixtures';
import { HttpClient } from '../../src/main/components/http/http-client';
import { LaunchBoxProvider } from '../../src/main/plugins/implementations/launchbox/launchbox-provider';
import { LaunchBoxCatalogueManager } from '../../src/main/plugins/implementations/launchbox/launchbox-catalogue-manager';
import {
  LaunchBoxDownloader,
  LAUNCHBOX_ARCHIVE_URL,
  MAX_LAUNCHBOX_ARCHIVE_BYTES
} from '../../src/main/plugins/implementations/launchbox/launchbox-downloader';
import {
  LaunchBoxGameReader,
  MAX_LAUNCHBOX_XML_BYTES
} from '../../src/main/plugins/implementations/launchbox/launchbox-game-reader';
import type { LaunchBoxGame, LaunchBoxRepository } from '../../src/main/plugins/implementations/launchbox/launchbox-repository';

const sample =
  '<LaunchBox><Game><DatabaseID>31</DatabaseID><Name>Retro Test</Name><Platform>Nintendo Entertainment System</Platform></Game></LaunchBox>';
function fakeStore() {
  let current: LaunchBoxGame[] = [
    {
      id: 5,
      title: 'Original',
      platform: 'NES',
      released: '',
      description: '',
      developer: '',
      publisher: '',
      genre: ''
    }
  ];
  let staging: LaunchBoxGame[] = [];
  let abandoned = 0;
  const store: LaunchBoxRepository = {
    searchLaunchBox: () => [],
    getLaunchBoxGame: (id) => current.find((game) => game.id === id) ?? null,
    beginLaunchBoxImport() {
      staging = [];
    },
    addLaunchBoxGame(game: LaunchBoxGame) {
      staging.push(game);
    },
    finishLaunchBoxImport() {
      current = staging;
      staging = [];
      return current.length;
    },
    abortLaunchBoxImport() {
      staging = [];
      abandoned++;
    }
  };
  return { store, games: () => current, aborted: () => abandoned };
}
function createCatalogue(store: LaunchBoxRepository, request: typeof fetch): LaunchBoxCatalogueManager {
  const archive = new ZipArchiveReader({
    maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
    maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
  });
  return new LaunchBoxCatalogueManager(
    store,
    new LaunchBoxDownloader(archive, new HttpClient(request)),
    new LaunchBoxGameReader()
  );
}
function control(): CatalogueOperationControl {
  return { signal: new AbortController().signal, reportProgress: () => {} };
}
const response = (bytes: Buffer) =>
  new Response(new Uint8Array(bytes), { status: 200, headers: { 'Content-Length': String(bytes.length) } });

test('downloads fixed official URL, extracts the archive and commits the parsed catalogue', async () => {
  const db = fakeStore();
  const events: CatalogueProgress[] = [];
  const launchBox = createCatalogue(db.store, async (url) => {
    assert.equal(String(url), LAUNCHBOX_ARCHIVE_URL);
    return response(createArchiveFixture(sample, 'Metadata.xml'));
  });
  const registry = new Registry<MetadataCatalogueManager>();
  registry.register(launchBox);
  const metadata = new Registry<MetadataProvider>();
  const metadataProvider = new LaunchBoxProvider(db.store);
  metadata.register(metadataProvider);
  assert.notEqual(metadata.require('launchbox'), registry.require('launchbox'));
  assert.deepEqual(metadata.identities(), registry.identities());
  assert.deepEqual(registry.identities(), [{ id: 'launchbox', name: 'LaunchBox' }]);
  const provider = registry.require('launchbox');
  const result = await provider.refresh({
    ...control(),
    reportProgress: (update) => events.push(update)
  });
  assert.deepEqual(result, { count: 1 });
  assert.equal(db.games()[0]?.title, 'Retro Test');
  assert.equal(metadataProvider.getCandidate('31')?.title, 'Retro Test');
  assert.ok(Array.isArray(metadataProvider.search({ query: 'Retro Test', system: 'NES' })));
  assert.equal((await metadata.require('launchbox').getCandidate('31'))?.title, 'Retro Test');
  assert.ok(events.some((event) => event.phase === 'download' && event.unit === 'bytes'));
  assert.ok(events.some((event) => event.phase === 'extract' && event.unit === 'bytes'));
  assert.deepEqual(
    events.filter((event) => event.phase === 'import'),
    [{ phase: 'import', processed: 1, total: null, unit: 'records' }]
  );
});

test('Archive extraction rejects corrupted contents and keeps existing catalogue untouched', async () => {
  const db = fakeStore();
  const bytes = createArchiveFixture(sample, 'Metadata.xml', { centralChecksum: 12345 });
  await assert.rejects(
    createCatalogue(db.store, async () => response(bytes)).refresh(control()),
    /integrity/
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('missing Metadata.xml is rejected without replacing the catalogue', async () => {
  const db = fakeStore();
  await assert.rejects(
    createCatalogue(db.store, async () => response(createArchiveFixture(sample, 'Other.xml'))).refresh(
      control()
    ),
    /Metadata.xml/
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('aborted download preserves old metadata', async () => {
  const db = fakeStore();
  const controller = new AbortController();
  await assert.rejects(
    createCatalogue(db.store, async () => response(createArchiveFixture(sample, 'Metadata.xml'))).refresh({
      signal: controller.signal,
      reportProgress: (update) => {
        if (update.phase === 'download') controller.abort();
      }
    })
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('aborted XML import rolls back staging without discarding the old catalogue', async () => {
  const db = fakeStore();
  const controller = new AbortController();
  await assert.rejects(
    createCatalogue(db.store, async () => response(createArchiveFixture(sample, 'Metadata.xml'))).refresh({
      signal: controller.signal,
      reportProgress: (update) => {
        if (update.phase === 'import') controller.abort();
      }
    })
  );
  assert.equal(db.games()[0]?.title, 'Original');
  assert.equal(db.aborted(), 1);
});

test('LaunchBox accepts a single Metadata.xml inside an archive directory', async () => {
  const db = fakeStore();
  const launchBox = createCatalogue(db.store, async () =>
    response(createArchiveFixture(sample, 'folder/Metadata.xml'))
  );
  assert.deepEqual(await launchBox.refresh(control()), { count: 1 });
  assert.equal(db.games()[0]?.title, 'Retro Test');
});

test('LaunchBox rejects unsafe redirects before requesting the redirected URL', async () => {
  const db = fakeStore();
  const requests: string[] = [];
  const launchBox = createCatalogue(db.store, async (url, options) => {
    requests.push(String(url));
    assert.equal(options?.redirect, 'manual');
    return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/Metadata.zip' } });
  });
  await assert.rejects(launchBox.refresh(control()), /Unsafe LaunchBox download redirect/);
  assert.deepEqual(requests, [LAUNCHBOX_ARCHIVE_URL]);
  assert.equal(db.games()[0]?.title, 'Original');
});

test('LaunchBox accepts a bounded official HTTPS redirect', async () => {
  const db = fakeStore();
  const requests: string[] = [];
  const launchBox = createCatalogue(db.store, async (url) => {
    requests.push(String(url));
    if (requests.length === 1) {
      return new Response(null, { status: 302, headers: { location: '/archives/Metadata.zip' } });
    }
    return response(createArchiveFixture(sample, 'Metadata.xml'));
  });
  assert.deepEqual(await launchBox.refresh(control()), { count: 1 });
  assert.deepEqual(requests, [
    LAUNCHBOX_ARCHIVE_URL,
    'https://gamesdb.launchbox-app.com/archives/Metadata.zip'
  ]);
});

test('a refresh can be retried after a download failure', async () => {
  const db = fakeStore();
  let fail = true;
  const launchBox = createCatalogue(db.store, async () =>
    fail ? new Response(null, { status: 503 }) : response(createArchiveFixture(sample, 'Metadata.xml'))
  );
  await assert.rejects(launchBox.refresh(control()), /HTTP 503/);
  assert.equal(db.games()[0]?.title, 'Original');
  fail = false;
  assert.deepEqual(await launchBox.refresh(control()), { count: 1 });
  assert.equal(db.games()[0]?.title, 'Retro Test');
});

test('LaunchBox reports import progress and rolls back when cancelled during staging', async () => {
  const games = Array.from(
    { length: 501 },
    (_, index) =>
      `<Game><DatabaseID>${index + 1}</DatabaseID><Name>Game</Name><Platform>NES</Platform></Game>`
  );
  const db = fakeStore();
  const bytes = createArchiveFixture(`<LaunchBox>${games.join('')}</LaunchBox>`, 'Metadata.xml');
  const launchBox = createCatalogue(db.store, async () => response(bytes));
  const progress: CatalogueProgress[] = [];
  assert.deepEqual(
    await launchBox.refresh({
      ...control(),
      reportProgress: (update) => {
        if (update.phase === 'import') progress.push(update);
      }
    }),
    { count: 501 }
  );
  assert.deepEqual(progress, [
    { phase: 'import', processed: 500, total: null, unit: 'records' },
    { phase: 'import', processed: 501, total: null, unit: 'records' }
  ]);
  const published = db.games();
  const controller = new AbortController();
  const cancelledProgress: CatalogueProgress[] = [];
  await assert.rejects(
    launchBox.refresh({
      signal: controller.signal,
      reportProgress: (update) => {
        if (update.phase === 'import') {
          cancelledProgress.push(update);
          controller.abort();
        }
      }
    }),
    { name: 'AbortError' }
  );
  assert.deepEqual(cancelledProgress, [progress[0]]);
  assert.equal(db.games(), published);
  assert.equal(db.aborted(), 1);
});

test('LaunchBox rejects entity declarations split across stream chunks and rolls back staging', async () => {
  const db = fakeStore();
  const prefix = ' '.repeat(64 * 1024 - 3);
  const bytes = createArchiveFixture(prefix + '<!DOCTYPE LaunchBox [<!ENTITY x "bad">]>' + sample, 'Metadata.xml');
  const launchBox = createCatalogue(db.store, async () => response(bytes));
  await assert.rejects(launchBox.refresh(control()), /entities/);
  assert.equal(db.games()[0]?.title, 'Original');
  assert.equal(db.aborted(), 1);
});

test('LaunchBox rejects inconsistent archive entry names without replacing the catalogue', async () => {
  const db = fakeStore();
  const bytes = createArchiveFixture(sample, 'Metadata.xml', { localName: 'Xetadata.xml' });
  await assert.rejects(
    createCatalogue(db.store, async () => response(bytes)).refresh(control()),
    /header mismatch/
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('empty catalogues are rejected without replacing published games', async () => {
  const db = fakeStore();
  const catalogue = createCatalogue(db.store, async () =>
    response(createArchiveFixture('<LaunchBox/>', 'Metadata.xml'))
  );
  await assert.rejects(catalogue.refresh(control()), /No LaunchBox games found/);
  assert.equal(db.games()[0]?.title, 'Original');
  assert.equal(db.aborted(), 1);
});

test('LaunchBox import preserves split UTF-8 characters and rolls back invalid encoding', async () => {
  const db = fakeStore();
  const prefix = '<LaunchBox>';
  const gamePrefix = '<Game><ID>31</ID><Name>';
  let xml = Buffer.from(
    prefix.padEnd(64 * 1024 - 1 - gamePrefix.length, ' ') +
      gamePrefix +
      'é &amp; 😀</Name><Platform>NES</Platform></Game></LaunchBox>'
  );
  const catalogue = createCatalogue(db.store, async () =>
    response(createArchiveFixture(xml, 'Metadata.xml'))
  );
  assert.deepEqual(await catalogue.refresh(control()), { count: 1 });
  assert.equal(db.games()[0].title, 'é & 😀');
  xml = Buffer.concat([Buffer.from('<LaunchBox>'), Buffer.from([0xff])]);
  await assert.rejects(catalogue.refresh(control()), /UTF-8/i);
  assert.equal(db.games()[0].title, 'é & 😀');
  assert.equal(db.aborted(), 1);
});
