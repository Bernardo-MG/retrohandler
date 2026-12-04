import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/database/sql/types';
import { openTestRepositories } from '../helpers/database';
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
