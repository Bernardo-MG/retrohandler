import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseHandle, Statement } from '../../src/main/components/sqlite';
import { openTestRepositories } from '../helpers/database';
import type { LibraryQuery } from '../../src/shared';
import type { GameMetadataInput } from '../../src/contracts/metadata';

function adapter(file: string, readOnly = false): DatabaseHandle {
  const db = new DatabaseSync(file, { readOnly });
  return {
    pragma: (sql) => db.exec(`PRAGMA ${sql}`),
    exec: (sql) => db.exec(sql),
    prepare: (sql) => db.prepare(sql) as Statement,
    transaction: (fn) => () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const value = fn();
        db.exec('COMMIT');
        return value;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close()
  };
}
const input: GameMetadataInput = {
  title: 'Example Game',
  description: 'An example game.',
  released: '1991-01-01',
  developer: 'Team',
  publisher: 'Publisher',
  genre: 'Platformer',
  provider: 'manual',
  providerId: null,
  providerSlug: null,
  artworkId: null
};
const source = '/games';
function scan(names: string[]) {
  return {
    source,
    systemId: 'nes',
    scannedAt: '2026-11-24T00:00:00Z',
    ignored: 0,
    games: names.map((name) => ({
      id: name,
      name,
      systemId: 'nes',
      folder: source,
      filename: name + '.nes',
      bytes: 100
    }))
  };
}
const query: LibraryQuery = {
  search: '',
  systemId: null,
  sort: 'name',
  descending: false,
  limit: 10,
  offset: 0
};

test('metadata survives reopen/rescan, and removal cascades', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-metadata-'));
  const file = path.join(dir, 'retrohandler.sqlite');
  try {
    const store = openTestRepositories(file, adapter);
    store.romSources.saveScan(scan(['one', 'two']));
    const saved = store.metadata.saveMetadata('one', input);
    assert.equal(saved.title, input.title);
    assert.equal(
      store.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.metadata?.title,
      'Example Game'
    );
    store.romSources.saveScan(scan(['one', 'two']));
    assert.equal(
      store.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.metadata?.description,
      input.description
    );
    store.database.close();
    const reopened = openTestRepositories(file, adapter);
    assert.equal(
      reopened.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.metadata?.title,
      'Example Game'
    );
    assert.throws(() => reopened.metadata.saveMetadata('not-present', input), /not found/);
    reopened.romSources.saveScan(scan(['two']));
    assert.equal(reopened.roms.queryLibrary(query).items[0].metadata, null);
    reopened.romSources.removeRomSource(source);
    assert.equal(reopened.roms.queryLibrary(query).total, 0);
    reopened.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('metadata writes preserve omitted artwork, replace explicit artwork and clear it with null', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-metadata-'));
  const store = openTestRepositories(path.join(dir, 'db.sqlite'), adapter);
  try {
    store.romSources.saveScan(scan(['one']));
    const { artworkId: _artworkId, ...withoutArtwork } = input;
    const first = store.metadata.saveMetadata('one', withoutArtwork);
    assert.equal(first.artworkId, null);
    assert.equal(first.systemOverride, null);

    const original = `${'a'.repeat(64)}.png`;
    const replacement = `${'b'.repeat(64)}.png`;
    store.metadata.saveMetadata('one', {
      ...input,
      artworkId: original,
      systemOverride: 'snes'
    });
    const preserved = store.metadata.saveMetadata('one', {
      ...withoutArtwork,
      title: 'Updated title'
    });
    assert.equal(preserved.artworkId, original);
    assert.equal(preserved.systemOverride, 'snes');
    assert.equal(store.roms.queryLibrary(query).items[0].metadata?.artworkId, original);

    const replaced = store.metadata.saveMetadata('one', {
      ...withoutArtwork,
      artworkId: replacement
    });
    assert.equal(replaced.artworkId, replacement);
    assert.equal(replaced.systemOverride, 'snes');

    const cleared = store.metadata.saveMetadata('one', {
      ...withoutArtwork,
      artworkId: null
    });
    assert.equal(cleared.artworkId, null);
    assert.equal(cleared.systemOverride, 'snes');
    assert.equal(store.roms.queryLibrary(query).items[0].metadata?.artworkId, null);
    assert.equal(store.metadata.getReferencedArtworkIds().size, 0);
  } finally {
    store.database.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual metadata validates bad input and artwork names', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-metadata-'));
  try {
    const store = openTestRepositories(path.join(dir, 'db.sqlite'), adapter);
    store.romSources.saveScan(scan(['one']));
    assert.throws(() => store.metadata.saveMetadata('one', { ...input, title: '' }), /Invalid/);
    assert.throws(
      () =>
        store.metadata.saveMetadata('one', {
          ...input,
          provider: '../invalid'
        }),
      /Invalid/
    );
    assert.throws(
      () => store.metadata.saveMetadata('one', { ...input, artworkId: '../../evil.png' }),
      /Invalid/
    );
    const metadata = store.metadata.saveMetadata('one', {
      ...input,
      provider: 'new-provider',
      providerId: 'game:abc-123'
    });
    assert.equal(metadata.provider, 'new-provider');
    assert.equal(store.roms.queryLibrary(query).items[0].metadata?.providerId, 'game:abc-123');
    assert.equal(store.roms.queryLibrary(query).items[0].metadata?.provider, 'new-provider');
    store.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('metadata and manual system survive rescans and reopen', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-system-'));
  const file = path.join(dir, 'retrohandler.sqlite');
  try {
    const initial = openTestRepositories(file, adapter);
    initial.romSources.saveScan(scan(['one', 'two']));
    initial.metadata.saveMetadata('one', input);
    initial.database.close();
    const store = openTestRepositories(file, adapter);
    assert.equal(store.roms.queryLibrary(query).items[0].metadata?.description, input.description);
    store.metadata.saveMetadata('one', { ...input, systemOverride: 'snes' });
    assert.equal(store.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.systemId, 'snes');
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'snes' }).total, 1);
    assert.equal(store.roms.listSystems().find((x) => x.systemId === 'snes')?.count, 1);
    store.romSources.saveScan(scan(['one', 'two']));
    assert.equal(store.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.systemId, 'snes');
    // Online metadata imports that omit systemOverride must not erase the manual assignment.
    store.metadata.saveMetadata('one', {
      ...input,
      title: 'Online updated',
      provider: 'launchbox'
    });
    assert.equal(store.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.systemId, 'snes');
    store.database.close();
    const reopened = openTestRepositories(file, adapter);
    assert.equal(
      reopened.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.metadata?.systemOverride,
      'snes'
    );
    reopened.metadata.saveMetadata('one', { ...input, systemOverride: null });
    assert.equal(reopened.roms.queryLibrary(query).items.find((x) => x.name === 'one')?.systemId, 'nes');
    assert.equal(reopened.roms.queryLibrary({ ...query, systemId: 'snes' }).total, 0);
    assert.throws(
      () => reopened.metadata.saveMetadata('one', { ...input, systemOverride: '    ' }),
      /Invalid/
    );
    reopened.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bulk system edits affect selected ROMs only and preserve saved metadata', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-bulk-'));
  try {
    const store = openTestRepositories(path.join(dir, 'retrohandler.sqlite'), adapter);
    store.romSources.saveScan(scan(['one', 'two', 'three']));
    store.metadata.saveMetadata('one', {
      ...input,
      title: 'Hand curated',
      artworkId: `${'a'.repeat(64)}.png`
    });
    assert.equal(
      store.metadata.bulkAssignSystem(
        {
          scope: 'selected',
          targets: [{ romId: 'one' }, { romId: 'two' }, { romId: 'one' }]
        },
        'snes'
      ),
      2
    );
    const rows = store.roms.queryLibrary(query).items;
    assert.equal(rows.find((r) => r.name === 'one')?.systemId, 'snes');
    assert.equal(rows.find((r) => r.name === 'two')?.systemId, 'snes');
    assert.equal(rows.find((r) => r.name === 'three')?.systemId, 'nes');
    assert.equal(rows.find((r) => r.name === 'one')?.metadata?.title, 'Hand curated');
    assert.equal(rows.find((r) => r.name === 'one')?.metadata?.artworkId, `${'a'.repeat(64)}.png`);
    assert.throws(
      () =>
        store.metadata.bulkAssignSystem(
          { scope: 'selected', targets: [{ romId: 'three' }, { romId: 'missing' }] },
          'snes'
        ),
      /no longer exists/
    );
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'snes' }).total, 2);
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'nes' }).items[0].metadata, null);
    store.romSources.saveScan(scan(['one', 'two', 'three']));
    assert.equal(store.roms.queryLibrary(query).items.find((r) => r.name === 'two')?.systemId, 'snes');
    store.database.close();
    const reopened = openTestRepositories(path.join(dir, 'retrohandler.sqlite'), adapter);
    assert.equal(reopened.roms.queryLibrary(query).items.find((r) => r.name === 'two')?.systemId, 'snes');
    assert.equal(
      reopened.metadata.bulkAssignSystem(
        {
          scope: 'selected',
          targets: [{ romId: 'one' }, { romId: 'two' }]
        },
        null
      ),
      2
    );
    assert.equal(reopened.roms.queryLibrary({ ...query, systemId: 'snes' }).total, 0);
    assert.equal(
      reopened.roms.queryLibrary(query).items.find((r) => r.name === 'one')?.metadata?.title,
      'Hand curated'
    );
    reopened.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('bulk select-all matches filtered result across pages and respects identification and system filters', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-bulk-all-'));
  try {
    const store = openTestRepositories(path.join(dir, 'retrohandler.sqlite'), adapter);
    store.romSources.saveScan(
      scan(Array.from({ length: 235 }, (_, i) => `Game-${String(i).padStart(3, '0')}`))
    );
    const selected = store.metadata.bulkAssignSystem(
      { scope: 'filtered', filter: { search: 'Game-', systemId: 'nes', identification: 'pending' } },
      'gb'
    );
    assert.equal(selected, 235);
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'gb', limit: 10 }).total, 235);
    assert.equal(
      store.metadata.bulkAssignSystem(
        {
          scope: 'filtered',
          filter: { search: 'Game-00', systemId: 'gb', identification: 'pending' }
        },
        'snes'
      ),
      10
    );
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'snes' }).total, 10);
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'gb' }).total, 225);
    assert.equal(
      store.metadata.bulkAssignSystem(
        {
          scope: 'filtered',
          filter: { search: 'Game-00', systemId: 'snes', identification: 'pending' }
        },
        null
      ),
      10
    );
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'nes' }).total, 10);
    assert.equal(
      store.metadata.bulkAssignSystem(
        {
          scope: 'filtered',
          filter: { search: 'definitely-not-present', systemId: null, identification: null }
        },
        'nes'
      ),
      0
    );
    assert.throws(
      () =>
        store.metadata.bulkAssignSystem(
          { scope: 'filtered', filter: { search: '', systemId: null, identification: null } },
          '\nInvalid'
        ),
      /Invalid/
    );
    store.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('system assignment affects all its directories across pages and can be cleared', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-source-system-'));
  try {
    const store = openTestRepositories(path.join(dir, 'retrohandler.sqlite'), adapter);
    store.romSources.saveScan(scan(Array.from({ length: 214 }, (_, i) => `C-${String(i).padStart(3, '0')}`)));
    const otherSource = source + '-another';
    const other = scan(['Other']);
    store.romSources.saveScan({
      ...other,
      source: otherSource,
      games: other.games.map((game) => ({ ...game, folder: otherSource }))
    });
    const unrelated = scan(['Unrelated']);
    store.romSources.saveScan({
      ...unrelated,
      source: source + '-gb',
      systemId: 'gb',
      games: unrelated.games.map((game) => ({ ...game, systemId: 'gb', folder: source + '-gb' }))
    });
    store.metadata.saveMetadata('C-000', { ...input, title: 'Keep this title' });
    const selection = {
      scope: 'filtered' as const,
      filter: { search: '', systemId: 'nes', identification: null }
    };
    assert.equal(store.metadata.bulkAssignSystem(selection, 'snes'), 215);
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'snes', limit: 10 }).total, 215);
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'gb' }).items[0].systemId, 'gb');
    assert.equal(
      store.roms.queryLibrary({ ...query, systemId: 'snes' }).items.find((row) => row.name === 'C-000')
        ?.metadata?.title,
      'Keep this title'
    );
    assert.equal(
      store.metadata.bulkAssignSystem(
        { ...selection, filter: { ...selection.filter, systemId: 'snes' } },
        null
      ),
      215
    );
    assert.equal(store.roms.queryLibrary({ ...query, systemId: 'nes', limit: 10 }).total, 215);
    store.database.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
