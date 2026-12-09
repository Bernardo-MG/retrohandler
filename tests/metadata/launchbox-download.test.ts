import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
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
import { withTestDirectory } from '../helpers/test-directory';
import { HttpClient } from '../../src/main/components/http/http-client';
import { LaunchBoxProvider } from '../../src/main/plugins/implementations/launchbox/launchbox-provider';
import {
  LaunchBoxCatalogue,
  LAUNCHBOX_ARCHIVE_URL,
  MAX_LAUNCHBOX_ARCHIVE_BYTES,
  MAX_LAUNCHBOX_XML_BYTES
} from '../../src/main/plugins/implementations/launchbox/launchbox-catalogue';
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
function createCatalogue(store: LaunchBoxRepository, request: typeof fetch): LaunchBoxCatalogue {
  const archive = new ZipArchiveReader({
    maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
    maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
  });
  return new LaunchBoxCatalogue(store, archive, new HttpClient(request));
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
  assert.deepEqual(provider.fileFormat, { name: 'LaunchBox Metadata XML', extensions: ['xml'] });
  const result = await provider.download({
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
    createCatalogue(db.store, async () => response(bytes)).download(control()),
    /integrity/
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('missing Metadata.xml is rejected without replacing the catalogue', async () => {
  const db = fakeStore();
  await assert.rejects(
    createCatalogue(db.store, async () => response(createArchiveFixture(sample, 'Other.xml'))).download(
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
    createCatalogue(db.store, async () => response(createArchiveFixture(sample, 'Metadata.xml'))).download({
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
    createCatalogue(db.store, async () => response(createArchiveFixture(sample, 'Metadata.xml'))).download({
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
  assert.deepEqual(await launchBox.download(control()), { count: 1 });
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
  await assert.rejects(launchBox.download(control()), /Unsafe LaunchBox download redirect/);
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
  assert.deepEqual(await launchBox.download(control()), { count: 1 });
  assert.deepEqual(requests, [
    LAUNCHBOX_ARCHIVE_URL,
    'https://gamesdb.launchbox-app.com/archives/Metadata.zip'
  ]);
});

test('manual imports replace a catalogue even after a download failure', async () => {
  const db = fakeStore();
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-update-retry-'));
  try {
    const filename = path.join(root, 'Metadata.xml');
    await writeFile(filename, sample);
    const launchBox = createCatalogue(db.store, async () => new Response(null, { status: 503 }));
    await assert.rejects(launchBox.download(control()), /HTTP 503/);
    const progress: CatalogueProgress[] = [];
    assert.deepEqual(
      await launchBox.importFile(filename, {
        ...control(),
        reportProgress: (update) => progress.push(update)
      }),
      { count: 1 }
    );
    assert.deepEqual(progress, [{ phase: 'import', processed: 1, total: null, unit: 'records' }]);
    assert.equal(db.games()[0]?.title, 'Retro Test');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('LaunchBox reports import progress and rolls back when cancelled during staging', async () =>
  withTestDirectory('retrohandler-import-progress-', async (root) => {
    const filename = path.join(root, 'Metadata.xml');
    const games = Array.from(
      { length: 501 },
      (_, index) =>
        `<Game><DatabaseID>${index + 1}</DatabaseID><Name>Game</Name><Platform>NES</Platform></Game>`
    );
    await writeFile(filename, `<LaunchBox>${games.join('')}</LaunchBox>`);
    const db = fakeStore();
    const launchBox = createCatalogue(db.store, async () => assert.fail('Manual imports must not use HTTP'));
    const progress: CatalogueProgress[] = [];
    assert.deepEqual(
      await launchBox.importFile(filename, {
        ...control(),
        reportProgress: (update) => progress.push(update)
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
      launchBox.importFile(filename, {
        signal: controller.signal,
        reportProgress: (update) => {
          cancelledProgress.push(update);
          controller.abort();
        }
      }),
      { name: 'AbortError' }
    );
    assert.deepEqual(cancelledProgress, [progress[0]]);
    assert.equal(db.games(), published);
    assert.equal(db.aborted(), 1);
  }));

test('LaunchBox rejects entity declarations split across stream chunks and rolls back staging', async () => {
  const db = fakeStore();
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-xml-chunks-'));
  try {
    const filename = path.join(root, 'Metadata.xml');
    const prefix = ' '.repeat(64 * 1024 - 3);
    await writeFile(filename, prefix + '<!DOCTYPE LaunchBox [<!ENTITY x "bad">]>' + sample);
    const launchBox = createCatalogue(db.store, async () => {
      throw new Error('Manual imports must not request the network.');
    });
    await assert.rejects(launchBox.importFile(filename, control()), /entities/);
    assert.equal(db.games()[0]?.title, 'Original');
    assert.equal(db.aborted(), 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('LaunchBox rejects inconsistent archive entry names without replacing the catalogue', async () => {
  const db = fakeStore();
  const bytes = createArchiveFixture(sample, 'Metadata.xml', { localName: 'Xetadata.xml' });
  await assert.rejects(
    createCatalogue(db.store, async () => response(bytes)).download(control()),
    /header mismatch/
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('unavailable XML rolls back staging and leaves published metadata readable', async () => {
  const db = fakeStore();
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-missing-xml-'));
  try {
    const catalogue = createCatalogue(db.store, async () => assert.fail('Manual imports must not use HTTP.'));
    const provider = new LaunchBoxProvider(db.store);
    await assert.rejects(catalogue.importFile(path.join(root, 'missing.xml'), control()));
    assert.equal(db.aborted(), 1);
    assert.equal(provider.getCandidate('5')?.title, 'Original');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('empty manual catalogues are rejected without replacing published games', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-empty-xml-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const filename = path.join(root, 'Metadata.xml');
  await writeFile(filename, '<LaunchBox/>');
  const db = fakeStore();
  const catalogue = createCatalogue(db.store, async () => assert.fail('Manual imports must not use HTTP.'));
  await assert.rejects(catalogue.importFile(filename, control()), /No LaunchBox games found/);
  assert.equal(db.games()[0]?.title, 'Original');
});

test('LaunchBox import preserves split UTF-8 characters and rolls back invalid encoding', async () =>
  withTestDirectory('rh-launchbox-chunks-', async (root) => {
    const db = fakeStore();
    const catalogue = createCatalogue(db.store, async () => {
      throw new Error('Unexpected HTTP request');
    });
    const file = path.join(root, 'Metadata.xml');
    const prefix = '<LaunchBox>';
    const gamePrefix = '<Game><ID>31</ID><Name>';
    await writeFile(
      file,
      prefix.padEnd(64 * 1024 - 1 - gamePrefix.length, ' ') +
        gamePrefix +
        'é &amp; 😀</Name><Platform>NES</Platform></Game></LaunchBox>'
    );
    assert.deepEqual(await catalogue.importFile(file, control()), { count: 1 });
    assert.equal(db.games()[0].title, 'é & 😀');
    await writeFile(file, Buffer.concat([Buffer.from('<LaunchBox>'), Buffer.from([0xff])]));
    await assert.rejects(catalogue.importFile(file, control()), /UTF-8/i);
    assert.equal(db.games()[0].title, 'é & 😀');
    assert.equal(db.aborted(), 1);
  }));
