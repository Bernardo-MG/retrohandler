import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/components/sqlite';
import { openTestRepositories } from '../helpers/database';
import type { ArtworkProvider, MetadataCatalogueManager } from '../../src/main/plugins/capabilities';
import type { LaunchBoxRepository } from '../../src/main/plugins/implementations/launchbox/launchbox-repository';
import { channels } from '../../src/ipc-channels';
import type { GameMetadata } from '../../src/contracts/metadata';
import { metadataIpc } from '../helpers/metadata-ipc';
import { registryOf } from '../helpers/registry';
import { LaunchBoxProvider } from '../../src/main/plugins/implementations/launchbox/launchbox-provider';
import { ZipArchiveReader } from '../../src/main/components/archives';
import { LaunchBoxCatalogueManager } from '../../src/main/plugins/implementations/launchbox/launchbox-catalogue-manager';
import {
  LaunchBoxDownloader,
  MAX_LAUNCHBOX_ARCHIVE_BYTES
} from '../../src/main/plugins/implementations/launchbox/launchbox-downloader';
import {
  LaunchBoxGameReader,
  MAX_LAUNCHBOX_XML_BYTES
} from '../../src/main/plugins/implementations/launchbox/launchbox-game-reader';
import { createArchiveFixture } from '../helpers/archive-fixtures';
import { HttpClient } from '../../src/main/components/http/http-client';

function launchBoxCatalogue(repository: LaunchBoxRepository, xml: () => string): LaunchBoxCatalogueManager {
  return new LaunchBoxCatalogueManager(
    repository,
    new LaunchBoxDownloader(
      new ZipArchiveReader({
        maxArchiveBytes: MAX_LAUNCHBOX_ARCHIVE_BYTES,
        maxEntryBytes: MAX_LAUNCHBOX_XML_BYTES
      }),
      new HttpClient(async () => new Response(new Uint8Array(createArchiveFixture(xml(), 'Metadata.xml'))))
    ),
    new LaunchBoxGameReader()
  );
}

const importControl = { signal: new AbortController().signal, reportProgress: () => {} };

function adapter(file: string, readOnly = false): DatabaseHandle {
  const db = new DatabaseSync(file, { readOnly });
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
    const xml =
      '<LaunchBox>' +
      sample(17, 'A &amp; B') +
      sample(18, 'A &amp; Better', 'Super Nintendo Entertainment System') +
      '</LaunchBox>';
    const dbfile = path.join(dir, 'retrohandler.sqlite');
    const store = openTestRepositories(dbfile, adapter);
    store.romSources.saveScan({
      source: '/games',
      systemId: 'nes',
      scannedAt: '2026-01-01',
      ignored: 0,
      games: [
        {
          id: '1',
          name: 'Local game',
          systemId: 'nes',
          folder: '/games',
          filename: 'a.nes',
          bytes: 1
        }
      ]
    });
    store.metadata.saveMetadata('1', {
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
      systemOverride: 'snes'
    });
    assert.deepEqual(await launchBoxCatalogue(store.launchBox, () => xml).refresh(importControl), { count: 2 });
    assert.equal(store.launchBox.searchLaunchBox('A & B', 'Nintendo Entertainment System')[0].id, 17);
    assert.equal(store.launchBox.getLaunchBoxGame(17)?.description, 'Good & old');
    assert.equal(
      store.roms.queryLibrary({
        search: '',
        systemId: null,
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
    const store = openTestRepositories(path.join(dir, 'retrohandler.sqlite'), adapter);
    let xml = sample(1, 'Existing');
    const provider = launchBoxCatalogue(store.launchBox, () => xml);
    assert.deepEqual(await provider.refresh(importControl), { count: 1 });
    xml = '<!DOCTYPE foo [<!ENTITY x "bad">]>' + sample(2, 'New');
    await assert.rejects(provider.refresh(importControl), /entities/);
    assert.equal(store.launchBox.getLaunchBoxGame(1)?.title, 'Existing');
    assert.equal(store.launchBox.getLaunchBoxGame(2), null);
    // A valid record before a malformed closing tag must not publish a partial catalogue.
    const partial = ('<LaunchBox>' + sample(2, 'New')).padEnd(64 * 1024, ' ');
    xml = partial + '</WrongRoot>';
    await assert.rejects(provider.refresh(importControl), /Malformed/);
    assert.equal(store.launchBox.getLaunchBoxGame(1)?.title, 'Existing');
    assert.equal(store.launchBox.getLaunchBoxGame(2), null);
    store.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('metadata IPC applies a LaunchBox candidate while retaining artwork and the system override', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-metadata-ipc-'));
  const repositories = openTestRepositories(path.join(root, 'retrohandler.sqlite'), adapter);
  try {
    repositories.romSources.saveScan({
      source: '/games',
      systemId: 'nes',
      scannedAt: '2026-01-01',
      ignored: 0,
      games: [{ id: '1', name: 'Local', systemId: 'nes', folder: '/games', filename: 'a.nes', bytes: 1 }]
    });
    const artworkId = 'a'.repeat(64) + '.png';
    repositories.metadata.saveMetadata('1', {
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
      systemOverride: 'snes'
    });
    const catalogues = registryOf<MetadataCatalogueManager>(
      launchBoxCatalogue(repositories.launchBox, () => sample(17, 'Imported title'))
    );
    const providers = registryOf(new LaunchBoxProvider(repositories.launchBox));
    assert.deepEqual(catalogues.identities(), providers.identities());
    await catalogues.require('launchbox').refresh({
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
    const target = { romId: '1' };
    const applied = await invoke<GameMetadata>(channels.applyMetadataCandidate, 'launchbox', target, '17');
    assert.equal(applied.title, 'Imported title');
    assert.equal(applied.provider, 'launchbox');
    assert.equal(applied.providerId, '17');
    assert.equal(applied.artworkId, artworkId);
    assert.equal(applied.systemOverride, 'snes');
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
