import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import type { EnrichmentProgress } from '../../src/contracts/enrichment';
import { PROVISIONAL_METADATA_SOURCE, type GameMetadataInput } from '../../src/contracts/metadata';
import type { CoverLookup } from '../../src/contracts/plugins/artwork';
import type { ArtworkProvider, MetadataProvider } from '../../src/main/plugins/capabilities';
import { CollectionEnrichment } from '../../src/main/services/library';
import { romSearchIdentity } from '../../src/rom/rom-search-identity';
import { openTestRepositories } from '../helpers/database';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import type { LibraryEntry } from '../../src/shared';

const artworkId = `${'a'.repeat(64)}.png`;
const fields = { description: '', released: '', developer: '', publisher: '', genre: '', providerSlug: null };
const manual: GameMetadataInput = { ...fields, title: 'Curated', provider: 'manual', providerId: null };
const coverRequest = (title: string): CoverLookup => ({
  system: 'nes',
  title,
  region: 'USA',
  revision: 'Rev 1'
});

function fixture(t: TestContext, names: string[]) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rh-enrichment-'));
  const repos = openTestRepositories(path.join(root, 'library.sqlite'), sqliteTestAdapter);
  t.after(() => {
    repos.database.close();
    rmSync(root, { recursive: true, force: true });
  });
  repos.romSources.saveScan({
    source: root,
    systemId: 'nes',
    scannedAt: '2026-01-01T00:00:00Z',
    ignored: 0,
    games: names.map((name, index) => ({
      id: `rom${index}`,
      name,
      systemId: 'nes',
      folder: root,
      filename: `${name} (USA) (Rev 1).nes`,
      bytes: 1
    }))
  });
  const entries = () =>
    repos.roms.queryLibrary({
      search: '',
      systemId: null,
      sort: 'name',
      descending: false,
      limit: 200,
      offset: 0
    }).items;
  return { ...repos, entries, job: new CollectionEnrichment(repos.roms, repos.metadata) };
}

function providers() {
  const queries: string[] = [];
  const covers: CoverLookup[] = [];
  const metadata: MetadataProvider = {
    id: 'database',
    name: 'Database',
    search: (request) => {
      assert.equal(request.exact, true);
      assert.equal(request.system, 'nes');
      queries.push(request.query);
      const candidate = { id: request.query, title: request.query, released: '', slug: null };
      return request.query === 'Ambiguous' ? [candidate, { ...candidate, id: 'different' }] : [candidate];
    },
    getMetadata: (id) => ({ ...fields, title: id, developer: 'Studio' })
  };
  const artwork: ArtworkProvider = {
    id: 'artwork',
    name: 'Artwork',
    getCover: async (query) => {
      covers.push(query);
      return artworkId;
    },
    search: async () => assert.fail('Automatic enrichment must not search a platform catalogue.')
  };
  return { metadata, artwork, queries, covers };
}

test('structured identity uses verified titles, explicit regions and revisions without guessing', () => {
  const entry: LibraryEntry = {
    id: 'rom',
    name: 'Provisional',
    systemId: 'nes',
    sourceSystemId: 'nes',
    source: '/roms',
    folder: '/roms',
    filename: 'Game (EU) (Rev 1) [!].nes',
    bytes: 1
  };
  assert.deepEqual(romSearchIdentity(entry), {
    system: 'nes',
    title: 'Game',
    region: 'Europe',
    revision: 'Rev 1'
  });
  assert.deepEqual(
    romSearchIdentity({ ...entry, identifiedTitle: 'Correct (Japan)', identificationStatus: 'verified' }),
    { system: 'nes', title: 'Correct', region: 'Japan', revision: 'Rev 1' }
  );
  assert.deepEqual(romSearchIdentity({ ...entry, filename: 'Game (Subtitle).nes' }), {
    system: 'nes',
    title: 'Game (Subtitle)',
    region: undefined,
    revision: undefined
  });
  assert.deepEqual(romSearchIdentity({ ...entry, filename: 'Game (region: Custom Territory).nes' }), {
    system: 'nes',
    title: 'Game',
    region: 'Custom Territory',
    revision: undefined
  });
});

test('enrichment saves exact matches, skips ambiguous metadata, preserves manual fields and is repeatable', async (t) => {
  const f = fixture(t, ['Exact', 'Ambiguous', 'Manual']);
  f.metadata.saveMetadata('rom2', { ...manual, artworkId, systemOverride: 'nes' });
  const p = providers();
  const progress: EnrichmentProgress[] = [];
  const receipt = await f.job.run(null, p.metadata, p.artwork, new AbortController().signal, (value) =>
    progress.push(value)
  );
  assert.deepEqual(receipt, {
    processed: 3,
    metadataAdded: 1,
    coversAdded: 2,
    unresolved: 1,
    errors: 0,
    cancelled: false
  });
  assert.deepEqual(p.queries, ['Ambiguous', 'Exact']);
  assert.deepEqual(p.covers, [coverRequest('Ambiguous'), coverRequest('Exact')]);
  assert.equal(progress.at(-1)?.total, 3);
  const data = f.entries();
  assert.equal(data.find(({ id }) => id === 'rom0')?.metadata?.developer, 'Studio');
  assert.equal(data.find(({ id }) => id === 'rom0')?.metadata?.providerId, 'Exact');
  assert.equal(data.find(({ id }) => id === 'rom1')?.metadata?.providerId, null);
  assert.equal(data.find(({ id }) => id === 'rom1')?.metadata?.provider, PROVISIONAL_METADATA_SOURCE);
  assert.equal(data.find(({ id }) => id === 'rom1')?.metadata?.artworkId, artworkId);
  assert.equal(data.find(({ id }) => id === 'rom2')?.metadata?.title, 'Curated');
  assert.equal(data.find(({ id }) => id === 'rom2')?.metadata?.systemOverride, 'nes');
  p.metadata.search = ({ query }) => [{ id: query, title: query, released: '', slug: null }];
  const again = await f.job.run('nes', p.metadata, p.artwork, new AbortController().signal, () => {});
  assert.equal(again.metadataAdded, 1);
  assert.equal(again.coversAdded, 0);
  assert.equal(again.unresolved, 0);
  assert.equal(f.entries().find(({ id }) => id === 'rom1')?.metadata?.artworkId, artworkId);
  assert.equal(p.covers.length, 2);
});

test('enrichment reports failures without losing successful metadata and supports cancellation', async (t) => {
  const f = fixture(t, ['A', 'B', 'C']);
  const p = providers();
  const controller = new AbortController();
  p.artwork.getCover = async (query, signal) => {
    assert.equal(signal, controller.signal);
    if (query.title === 'A') {
      throw new Error('Unavailable source');
    }
    controller.abort();
    return artworkId;
  };
  const progress: EnrichmentProgress[] = [];
  const receipt = await f.job.run('nes', p.metadata, p.artwork, controller.signal, (value) =>
    progress.push(value)
  );
  assert.equal(receipt.cancelled, true);
  assert.equal(receipt.processed, 1);
  assert.equal(receipt.errors, 1);
  assert.equal(receipt.metadataAdded, 2);
  assert.equal(receipt.coversAdded, 0);
  assert.match(progress[0].lastError ?? '', /Unavailable source/);
  assert.equal(f.entries()[0].metadata?.title, 'A');
  assert.equal(f.entries()[1].metadata?.title, 'B');
  assert.equal(f.entries()[1].metadata?.artworkId, null);
  assert.equal(f.entries()[2].metadata, null);
});

test('enrichment reads the entire collection in pages rather than just the visible page', async (t) => {
  const f = fixture(
    t,
    Array.from({ length: 205 }, (_, i) => `Game ${String(i).padStart(3, '0')}`)
  );
  const p = providers();
  const receipt = await f.job.run(null, p.metadata, p.artwork, new AbortController().signal, () => {});
  assert.equal(receipt.processed, 205);
  assert.equal(receipt.metadataAdded, 205);
  assert.equal(receipt.coversAdded, 205);
  assert.equal(p.queries.length, 205);
  assert.equal(new Set(p.queries).size, 205);
});

test('system assignment placeholders remain eligible for automatic metadata while preserving the override', async (t) => {
  const f = fixture(t, ['Assigned']);
  f.metadata.bulkAssignSystem({ scope: 'selected', targets: [{ romId: 'rom0' }] }, 'nes');
  assert.equal(f.entries()[0].metadata?.provider, PROVISIONAL_METADATA_SOURCE);
  const p = providers();
  const result = await f.job.run('nes', p.metadata, p.artwork, new AbortController().signal, () => {});
  assert.equal(result.metadataAdded, 1);
  assert.equal(f.entries()[0].metadata?.systemOverride, 'nes');
  assert.equal(f.entries()[0].metadata?.provider, 'database');
});
