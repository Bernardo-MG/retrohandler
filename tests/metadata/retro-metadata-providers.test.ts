import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { openTestRepositories } from '../helpers/database';
import type { ArtworkProvider, MetadataCatalogueManager } from '../../src/main/plugins/capabilities';
import { channels } from '../../src/ipc-channels';
import type { GameMetadata } from '../../src/contracts/metadata';
import { metadataIpc } from '../helpers/metadata-ipc';
import { registryOf } from '../helpers/registry';
import { LaunchBox } from '../../src/main/plugins/implementations/launchbox/launchbox';
import { createArchiveFixture } from '../helpers/archive-fixtures';
import { HttpClient } from '../../src/main/components/http/http-client';

function launchBoxCatalogue(folder: string, xml: () => string): LaunchBox {
  return new LaunchBox(
    path.join(folder, 'launchbox.sqlite'),
    new HttpClient(async () => new Response(new Uint8Array(createArchiveFixture(xml(), 'Metadata.xml')))),
    undefined,
    undefined,
    sqliteTestAdapter
  );
}

const importControl = { signal: new AbortController().signal, reportProgress: () => {} };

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
    const store = openTestRepositories(dbfile, sqliteTestAdapter);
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
    assert.deepEqual(await launchBoxCatalogue(dir, () => xml).refreshCatalogue(importControl), { count: 2 });
    assert.equal(store.launchBox.search('A & B', 'Nintendo Entertainment System')[0].id, 17);
    assert.equal(store.launchBox.getGame(17)?.description, 'Good & old');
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
    const reopened = openTestRepositories(dbfile, sqliteTestAdapter);
    assert.equal(reopened.launchBox.search('A &', 'Super Nintendo Entertainment System').length, 2);
    reopened.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('malformed import never replaces an existing LaunchBox catalogue', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-'));
  try {
    const store = openTestRepositories(path.join(dir, 'retrohandler.sqlite'), sqliteTestAdapter);
    let xml = sample(1, 'Existing');
    const provider = launchBoxCatalogue(dir, () => xml);
    assert.equal(provider.getCatalogueStatus(), 'missing');
    assert.deepEqual(await provider.refreshCatalogue(importControl), { count: 1 });
    assert.equal(provider.getCatalogueStatus(), 'available');
    xml = '<!DOCTYPE foo [<!ENTITY x "bad">]>' + sample(2, 'New');
    await assert.rejects(provider.refreshCatalogue(importControl), /entities/);
    assert.equal(provider.getCatalogueStatus(), 'available');
    assert.equal(store.launchBox.getGame(1)?.title, 'Existing');
    assert.equal(store.launchBox.getGame(2), null);
    // A valid record before a malformed closing tag must not publish a partial catalogue.
    const partial = ('<LaunchBox>' + sample(2, 'New')).padEnd(64 * 1024, ' ');
    xml = partial + '</WrongRoot>';
    await assert.rejects(provider.refreshCatalogue(importControl), /Malformed/);
    assert.equal(store.launchBox.getGame(1)?.title, 'Existing');
    assert.equal(store.launchBox.getGame(2), null);
    store.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('metadata IPC applies a LaunchBox candidate while retaining artwork and the system override', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-metadata-ipc-'));
  const repositories = openTestRepositories(path.join(root, 'retrohandler.sqlite'), sqliteTestAdapter);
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
    const launchBox = launchBoxCatalogue(root, () => sample(17, 'Imported title'));
    const catalogues = registryOf<MetadataCatalogueManager>(launchBox);
    const providers = registryOf(launchBox);
    assert.deepEqual(catalogues.identities(), providers.identities());
    await catalogues.require('launchbox').refreshCatalogue({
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
