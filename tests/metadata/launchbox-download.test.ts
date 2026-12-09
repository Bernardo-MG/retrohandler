import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/components/sqlite';
import { createDefaultSystemCatalogue } from '../../src/main/systems';
import { LaunchBoxCatalogueWriter } from '../../src/main/plugins/implementations/launchbox/launchbox-catalogue-writer';
import { LaunchBoxStorage } from '../../src/main/plugins/implementations/launchbox/launchbox-storage';
import { SqliteLaunchBoxRepository } from '../../src/main/plugins/implementations/launchbox/sqlite-launchbox-repository';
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
import type { LaunchBoxGame } from '../../src/main/plugins/implementations/launchbox/launchbox-game';

const sample =
  '<LaunchBox><Game><DatabaseID>31</DatabaseID><Name>Retro Test</Name><Platform>Nintendo Entertainment System</Platform></Game></LaunchBox>';
async function fixture(t: TestContext) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-download-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'launchbox.sqlite');
  const adapter = (filename: string, readOnly: boolean): DatabaseHandle => {
    const db = new DatabaseSync(filename, { readOnly });
    return {
      pragma: (sql) => db.exec(`PRAGMA ${sql}`),
      exec: (sql) => db.exec(sql),
      prepare: (sql) => db.prepare(sql) as Statement,
      transaction: (operation) => () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const result = operation();
          db.exec('COMMIT');
          return result;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
      close: () => db.close()
    };
  };
  const writer = new LaunchBoxCatalogueWriter(file, adapter);
  const storage = new LaunchBoxStorage(file, adapter);
  const store = new SqliteLaunchBoxRepository(storage, createDefaultSystemCatalogue);
  await writer.write(
    [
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
    ],
    control()
  );
  return {
    writer,
    file,
    storage,
    store,
    games: (): LaunchBoxGame[] => {
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        return db
          .prepare(
            'SELECT id, title, platform, released, description, developer, publisher, genre FROM games ORDER BY id'
          )
          .all() as unknown as LaunchBoxGame[];
      } finally {
        db.close();
      }
    },
    files: () => readdirSync(root)
  };
}
function createCatalogue(
  db: Awaited<ReturnType<typeof fixture>>,
  request: typeof fetch
): LaunchBoxCatalogueManager {
  const archive = new ZipArchiveReader({
    maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
    maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
  });
  return new LaunchBoxCatalogueManager(
    db.writer,
    new LaunchBoxDownloader(archive, new HttpClient(request)),
    new LaunchBoxGameReader(),
    db.storage
  );
}
function control(): CatalogueOperationControl {
  return { signal: new AbortController().signal, reportProgress: () => {} };
}
const response = (bytes: Buffer) =>
  new Response(new Uint8Array(bytes), { status: 200, headers: { 'Content-Length': String(bytes.length) } });

test('downloads fixed official URL, extracts the archive and commits the parsed catalogue', async (t) => {
  const db = await fixture(t);
  const events: CatalogueProgress[] = [];
  const launchBox = createCatalogue(db, async (url) => {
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
  assert.equal(await provider.status(), 'available');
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

test('Archive extraction rejects corrupted contents and keeps existing catalogue untouched', async (t) => {
  const db = await fixture(t);
  const bytes = createArchiveFixture(sample, 'Metadata.xml', { centralChecksum: 12345 });
  await assert.rejects(createCatalogue(db, async () => response(bytes)).refresh(control()), /integrity/);
  assert.equal(db.games()[0]?.title, 'Original');
});

test('missing Metadata.xml is rejected without replacing the catalogue', async (t) => {
  const db = await fixture(t);
  await assert.rejects(
    createCatalogue(db, async () => response(createArchiveFixture(sample, 'Other.xml'))).refresh(control()),
    /Metadata.xml/
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('aborted download preserves old metadata', async (t) => {
  const db = await fixture(t);
  const controller = new AbortController();
  await assert.rejects(
    createCatalogue(db, async () => response(createArchiveFixture(sample, 'Metadata.xml'))).refresh({
      signal: controller.signal,
      reportProgress: (update) => {
        if (update.phase === 'download') controller.abort();
      }
    })
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('LaunchBox network deadline cancels a stalled request without changing the catalogue', async (t) => {
  const db = await fixture(t);
  const deadline = new AbortController();
  t.mock.method(AbortSignal, 'timeout', (milliseconds: number) => {
    assert.equal(milliseconds, 15 * 60 * 1000);
    return deadline.signal;
  });
  const launchBox = createCatalogue(db, async (_url, options) => {
    const signal = options?.signal;
    assert.ok(signal);
    deadline.abort();
    signal.throwIfAborted();
    assert.fail('Expected network cancellation');
  });
  const operation = control();
  await assert.rejects(launchBox.refresh(operation), { name: 'AbortError' });
  assert.equal(operation.signal.aborted, false);
  assert.equal(db.games()[0]?.title, 'Original');
});

test('LaunchBox network deadline does not cancel local extraction or import', async (t) => {
  const db = await fixture(t);
  const deadline = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => deadline.signal);
  const launchBox = createCatalogue(db, async () => response(createArchiveFixture(sample, 'Metadata.xml')));
  const result = await launchBox.refresh({
    ...control(),
    reportProgress: (progress) => {
      if (progress.phase === 'extract') {
        deadline.abort();
      }
    }
  });
  assert.equal(deadline.signal.aborted, true);
  assert.deepEqual(result, { count: 1 });
  assert.equal(db.games()[0]?.title, 'Retro Test');
});

test('aborted XML import discards the unpublished database without discarding the old catalogue', async (t) => {
  const db = await fixture(t);
  const controller = new AbortController();
  await assert.rejects(
    createCatalogue(db, async () => response(createArchiveFixture(sample, 'Metadata.xml'))).refresh({
      signal: controller.signal,
      reportProgress: (update) => {
        if (update.phase === 'import') controller.abort();
      }
    })
  );
  assert.equal(db.games()[0]?.title, 'Original');
  assert.deepEqual(db.files(), ['launchbox.sqlite']);
});

test('LaunchBox accepts a single Metadata.xml inside an archive directory', async (t) => {
  const db = await fixture(t);
  const launchBox = createCatalogue(db, async () =>
    response(createArchiveFixture(sample, 'folder/Metadata.xml'))
  );
  assert.deepEqual(await launchBox.refresh(control()), { count: 1 });
  assert.equal(db.games()[0]?.title, 'Retro Test');
});

test('LaunchBox rejects unsafe redirects before requesting the redirected URL', async (t) => {
  const db = await fixture(t);
  const requests: string[] = [];
  const launchBox = createCatalogue(db, async (url, options) => {
    requests.push(String(url));
    assert.equal(options?.redirect, 'manual');
    return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/Metadata.zip' } });
  });
  await assert.rejects(launchBox.refresh(control()), /Unsafe LaunchBox download redirect/);
  assert.deepEqual(requests, [LAUNCHBOX_ARCHIVE_URL]);
  assert.equal(db.games()[0]?.title, 'Original');
});

test('LaunchBox accepts a bounded official HTTPS redirect', async (t) => {
  const db = await fixture(t);
  const requests: string[] = [];
  const launchBox = createCatalogue(db, async (url) => {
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

test('a refresh can be retried after a download failure', async (t) => {
  const db = await fixture(t);
  let fail = true;
  const launchBox = createCatalogue(db, async () =>
    fail ? new Response(null, { status: 503 }) : response(createArchiveFixture(sample, 'Metadata.xml'))
  );
  await assert.rejects(launchBox.refresh(control()), /HTTP 503/);
  assert.equal(db.games()[0]?.title, 'Original');
  fail = false;
  assert.deepEqual(await launchBox.refresh(control()), { count: 1 });
  assert.equal(db.games()[0]?.title, 'Retro Test');
});

test('LaunchBox reports import progress and rolls back when cancelled during construction', async (t) => {
  const games = Array.from(
    { length: 501 },
    (_, index) =>
      `<Game><DatabaseID>${index + 1}</DatabaseID><Name>Game</Name><Platform>NES</Platform></Game>`
  );
  const db = await fixture(t);
  const bytes = createArchiveFixture(`<LaunchBox>${games.join('')}</LaunchBox>`, 'Metadata.xml');
  const launchBox = createCatalogue(db, async () => response(bytes));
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
  assert.deepEqual(db.games(), published);
  assert.deepEqual(db.files(), ['launchbox.sqlite']);
});

test('LaunchBox rejects entity declarations split across stream chunks and discards the unpublished database', async (t) => {
  const db = await fixture(t);
  const prefix = ' '.repeat(64 * 1024 - 3);
  const bytes = createArchiveFixture(
    prefix + '<!DOCTYPE LaunchBox [<!ENTITY x "bad">]>' + sample,
    'Metadata.xml'
  );
  const launchBox = createCatalogue(db, async () => response(bytes));
  await assert.rejects(launchBox.refresh(control()), /entities/);
  assert.equal(db.games()[0]?.title, 'Original');
  assert.deepEqual(db.files(), ['launchbox.sqlite']);
});

test('LaunchBox rejects inconsistent archive entry names without replacing the catalogue', async (t) => {
  const db = await fixture(t);
  const bytes = createArchiveFixture(sample, 'Metadata.xml', { localName: 'Xetadata.xml' });
  await assert.rejects(
    createCatalogue(db, async () => response(bytes)).refresh(control()),
    /header mismatch/
  );
  assert.equal(db.games()[0]?.title, 'Original');
});

test('empty catalogues are rejected without replacing published games', async (t) => {
  const db = await fixture(t);
  const catalogue = createCatalogue(db, async () =>
    response(createArchiveFixture('<LaunchBox/>', 'Metadata.xml'))
  );
  await assert.rejects(catalogue.refresh(control()), /No LaunchBox games found/);
  assert.equal(db.games()[0]?.title, 'Original');
  assert.deepEqual(db.files(), ['launchbox.sqlite']);
});

test('LaunchBox import preserves split UTF-8 characters and rolls back invalid encoding', async (t) => {
  const db = await fixture(t);
  const prefix = '<LaunchBox>';
  const gamePrefix = '<Game><ID>31</ID><Name>';
  let xml = Buffer.from(
    prefix.padEnd(64 * 1024 - 1 - gamePrefix.length, ' ') +
      gamePrefix +
      'é &amp; 😀</Name><Platform>NES</Platform></Game></LaunchBox>'
  );
  const catalogue = createCatalogue(db, async () => response(createArchiveFixture(xml, 'Metadata.xml')));
  assert.deepEqual(await catalogue.refresh(control()), { count: 1 });
  assert.equal(db.games()[0].title, 'é & 😀');
  xml = Buffer.concat([Buffer.from('<LaunchBox>'), Buffer.from([0xff])]);
  await assert.rejects(catalogue.refresh(control()), /UTF-8/i);
  assert.equal(db.games()[0].title, 'é & 😀');
  assert.deepEqual(db.files(), ['launchbox.sqlite']);
});

test('conditional refresh skips extraction and import when the published catalogue is unchanged', async (t) => {
  const db = await fixture(t);
  const etag = '"catalogue-v1"';
  const archive = createArchiveFixture(sample, 'Metadata.xml');
  let requests = 0;
  const manager = createCatalogue(db, async (_url, options) => {
    const headers = new Headers(options?.headers);
    requests++;
    if (requests === 1) {
      assert.equal(headers.get('if-none-match'), null);
      return new Response(new Uint8Array(archive), { headers: { etag } });
    }
    assert.equal(headers.get('if-none-match'), etag);
    return new Response(null, { status: 304 });
  });
  assert.deepEqual(await manager.refresh(control()), { count: 1 });
  const events: CatalogueProgress[] = [];
  assert.deepEqual(await manager.refresh({ ...control(), reportProgress: (event) => events.push(event) }), {
    count: 1
  });
  assert.equal(requests, 2);
  assert.deepEqual(events, []);
  assert.equal(db.games()[0]?.title, 'Retro Test');
  assert.equal(db.storage.refreshInfo()?.validator?.etag, etag);
});

test('a catalogue disappearing during a conditional request triggers an unconditional download', async (t) => {
  const db = await fixture(t);
  const etag = '"catalogue-v1"';
  const archive = createArchiveFixture(sample, 'Metadata.xml');
  let requests = 0;
  const manager = createCatalogue(db, async (_url, options) => {
    const headers = new Headers(options?.headers);
    requests++;
    if (requests === 2) {
      assert.equal(headers.get('if-none-match'), etag);
      rmSync(db.file);
      return new Response(null, { status: 304 });
    }
    assert.equal(headers.get('if-none-match'), null);
    return new Response(new Uint8Array(archive), { headers: { etag } });
  });
  await manager.refresh(control());
  assert.deepEqual(await manager.refresh(control()), { count: 1 });
  assert.equal(requests, 3);
  assert.equal(db.storage.status(), 'available');
});

test('Last-Modified is used when ETag is absent and unsolicited 304 is rejected', async (t) => {
  const db = await fixture(t);
  const lastModified = 'Wed, 09 Dec 2026 12:00:00 GMT';
  const archive = createArchiveFixture(sample, 'Metadata.xml');
  let requests = 0;
  const manager = createCatalogue(db, async (_url, options) => {
    const headers = new Headers(options?.headers);
    requests++;
    assert.equal(headers.get('if-none-match'), null);
    if (requests === 1) {
      assert.equal(headers.get('if-modified-since'), null);
      return new Response(new Uint8Array(archive), { headers: { 'last-modified': lastModified } });
    }
    assert.equal(headers.get('if-modified-since'), lastModified);
    return new Response(null, { status: 304 });
  });
  await manager.refresh(control());
  assert.deepEqual(await manager.refresh(control()), { count: 1 });
  rmSync(db.file);
  await assert.rejects(
    createCatalogue(db, async () => new Response(null, { status: 304 })).refresh(control()),
    /HTTP 304/
  );
  assert.equal(db.storage.status(), 'missing');
});
