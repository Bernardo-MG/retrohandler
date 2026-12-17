import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import type { CollectionApi } from '../../src/contracts/collection-api';
import { channels } from '../../src/ipc-channels';
import { createCollectionDesktopApi } from '../../src/preload/desktop-api';
import type { IpcTransport } from '../../src/preload/ipc/ipc-client';

class Transport extends EventEmitter implements IpcTransport {
  readonly requests: { channel: string; args: unknown[] }[] = [];
  readonly response = { collection: true };

  public async invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    this.requests.push({ channel, args });
    return this.response;
  }
}

const requests = {
  queryCollection: [
    { search: '', systemId: null, sort: 'title', descending: false, limit: 20, offset: 0 },
    'query'
  ],
  cancelCollectionQuery: ['query'],
  getCollectionStatistics: [],
  getCollectionFiles: ['rom'],
  chooseCollectionFolder: [],
  scanCollection: ['folder', 'nes', 'scan'],
  cancelCollectionScan: ['scan'],
  relocateCollectionRom: ['rom', 'folder', 'game.nes'],
  removeCollectionRoms: [['rom']],
  setCollectionSystem: ['nes', ['rom']],
  listGameGroups: [],
  createGameGroup: ['Game', ['rom']],
  renameGameGroup: [1, 'New title'],
  setGameGroup: [null, ['rom']],
  removeGameGroup: [1],
  listCollectionDats: [],
  importCollectionDat: [],
  removeCollectionDat: [1],
  inspectCollectionRom: ['rom', 'inspect'],
  inspectCollectionSystem: ['nes', 'inspect'],
  cancelCollectionInspection: ['inspect'],
  getCollectionIdentification: ['rom'],
  compareCollectionRom: ['rom', 2],
  getCollectionMetadata: ['rom'],
  getReferenceCatalogues: [],
  updateCollectionMetadata: ['rom', { releaseDate: '2000', genres: ['action'] }],
  applyCollectionMetadata: ['provider', 'rom', 'candidate', ['title']],
  listCollectionArtworks: ['rom'],
  listCollectionArtworkProviders: [],
  findCollectionArtwork: ['provider', { system: 'nes', title: 'Game', type: 'boxart' }],
  searchCollectionArtwork: ['provider', { system: 'nes', query: 'Game', type: 'logo' }],
  assignCollectionArtwork: ['rom', 'boxart', 'image.png'],
  removeCollectionArtwork: ['rom', 'boxart'],
  enrichCollectionMetadata: [
    { systemId: null, artworkProviderId: 'provider', artworkTypes: ['logo'] },
    'enrich'
  ],
  cancelCollectionEnrichment: ['enrich']
} satisfies { [K in Exclude<keyof CollectionApi, `on${string}`>]: Parameters<CollectionApi[K]> };

test('collection bridge forwards every collection request without exposing legacy model operations', async () => {
  const transport = new Transport();
  const api = createCollectionDesktopApi(transport);
  for (const [method, args] of Object.entries(requests)) {
    const key = method as keyof typeof requests;
    assert.equal(await Reflect.apply(api[key], api, args), transport.response);
    assert.deepEqual(transport.requests.at(-1), { channel: channels[key], args });
  }
  for (const method of [
    'listRomSources',
    'scanIndexedFolder',
    'queryLibrary',
    'metadataSave',
    'bulkAssignSystem'
  ]) {
    assert.equal(Object.hasOwn(api, method), false);
  }
  assert.equal(await api.listExporters(), transport.response);
  assert.equal(await api.listMetadataProviders(), transport.response);
  assert.equal(await api.getSettings(), transport.response);
});

test('collection progress exposes only the payload and independent unsubscribe functions', () => {
  const transport = new Transport();
  const api = createCollectionDesktopApi(transport);
  for (const method of [
    'onCollectionScanProgress',
    'onCollectionInspectionProgress',
    'onCollectionEnrichmentProgress'
  ] as const) {
    const received: unknown[][] = [];
    const unsubscribe = Reflect.apply(api[method], api, [(...args: unknown[]) => received.push(args)]);
    const payload = { jobId: 'job', progress: { processed: 1 } };
    transport.emit(channels[method], { sender: 'private' }, payload);
    assert.deepEqual(received, [[payload]]);
    unsubscribe();
    transport.emit(channels[method], {}, payload);
    assert.deepEqual(received, [[payload]]);
  }
});
