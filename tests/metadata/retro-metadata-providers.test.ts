import { LaunchBoxDatabase } from '../../src/main/plugins/implementations/launchbox/launchbox-database';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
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

test('LaunchBox import is searchable offline, persists across catalogue instances', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-'));
  try {
    const xml =
      '<LaunchBox>' +
      sample(17, 'A &amp; B') +
      sample(18, 'A &amp; Better', 'Super Nintendo Entertainment System') +
      '</LaunchBox>';
    assert.deepEqual(await launchBoxCatalogue(dir, () => xml).refreshCatalogue(importControl), { count: 2 });
    const catalogue = new LaunchBoxDatabase(path.join(dir, 'launchbox.sqlite'), sqliteTestAdapter);
    assert.equal(catalogue.search('A & B', 'Nintendo Entertainment System')[0].id, 17);
    assert.equal(catalogue.getGame(17)?.description, 'Good & old');
    const reopened = new LaunchBoxDatabase(path.join(dir, 'launchbox.sqlite'), sqliteTestAdapter);
    assert.deepEqual(
      reopened.search('A &', 'Super Nintendo Entertainment System').map(({ id }) => id),
      [18]
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('malformed import never replaces an existing LaunchBox catalogue', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-'));
  try {
    const catalogue = new LaunchBoxDatabase(path.join(dir, 'launchbox.sqlite'), sqliteTestAdapter);
    let xml = sample(1, 'Existing');
    const provider = launchBoxCatalogue(dir, () => xml);
    assert.equal(provider.getCatalogueStatus(), 'missing');
    assert.deepEqual(await provider.refreshCatalogue(importControl), { count: 1 });
    assert.equal(provider.getCatalogueStatus(), 'available');
    xml = '<!DOCTYPE foo [<!ENTITY x "bad">]>' + sample(2, 'New');
    await assert.rejects(provider.refreshCatalogue(importControl), /entities/);
    assert.equal(provider.getCatalogueStatus(), 'available');
    assert.equal(catalogue.getGame(1)?.title, 'Existing');
    assert.equal(catalogue.getGame(2), null);
    // A valid record before a malformed closing tag must not publish a partial catalogue.
    const partial = ('<LaunchBox>' + sample(2, 'New')).padEnd(64 * 1024, ' ');
    xml = partial + '</WrongRoot>';
    await assert.rejects(provider.refreshCatalogue(importControl), /Malformed/);
    assert.equal(catalogue.getGame(1)?.title, 'Existing');
    assert.equal(catalogue.getGame(2), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
