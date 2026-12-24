import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import type { LibraryApi } from '../../src/contracts/library-api';
import { channels } from '../../src/ipc-channels';
import { createDesktopApi } from '../../src/preload/desktop-api';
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
  queryLibrary: [
    { search: '', systemId: null, sort: 'title', descending: false, limit: 20, offset: 0 },
    'query'
  ],
  cancelLibraryQuery: ['query'],
  getLibraryStatistics: [],
  getRomFiles: ['rom'],
  chooseRomFolder: [],
  scanRoms: ['folder', 'nes', 'scan'],
  cancelRomScan: ['scan'],
  relocateRom: ['rom', 'folder', 'game.nes'],
  removeRoms: [['rom']],
  assignRomSystem: ['nes', ['rom']],
  listGameGroups: [],
  createGameGroup: ['Game', ['rom']],
  renameGameGroup: [1, 'New title'],
  setGameGroup: [null, ['rom']],
  removeGameGroup: [1],
  listDatCatalogues: [],
  importDatCatalogue: [],
  removeDatCatalogue: [1],
  inspectRom: ['rom', 'inspect'],
  inspectSystem: ['nes', 'inspect'],
  cancelInspection: ['inspect'],
  getRomIdentification: ['rom'],
  compareRom: ['rom', 2],
  getRomMetadata: ['rom'],
  getReferenceCatalogues: [],
  updateRomMetadata: ['rom', { releaseDate: '2000', genres: ['action'] }],
  applyRomMetadata: ['provider', 'rom', 'candidate', ['title']],
  listRomArtworks: ['rom'],
  listArtworkProviders: [],
  findRomArtwork: ['provider', { system: 'nes', title: 'Game', type: 'boxart' }],
  searchRomArtwork: ['provider', { system: 'nes', query: 'Game', type: 'logo' }],
  assignRomArtwork: ['rom', 'boxart', 'image.png'],
  removeRomArtwork: ['rom', 'boxart'],
  enrichRomMetadata: [{ systemId: null, artworkProviderId: 'provider', artworkTypes: ['logo'] }, 'enrich'],
  cancelRomEnrichment: ['enrich']
} satisfies { [K in Exclude<keyof LibraryApi, `on${string}`>]: Parameters<LibraryApi[K]> };

test('library bridge forwards every library request without exposing legacy model operations', async () => {
  const transport = new Transport();
  const api = createDesktopApi(transport);
  for (const [method, args] of Object.entries(requests)) {
    const key = method as keyof typeof requests;
    assert.equal(await Reflect.apply(api[key], api, args), transport.response);
    assert.deepEqual(transport.requests.at(-1), { channel: channels[key], args });
  }
  for (const method of [
    'listRomSources',
    'scanIndexedFolder',
    'queryCollection',
    'metadataSave',
    'bulkAssignSystem'
  ]) {
    assert.equal(Object.hasOwn(api, method), false);
  }
  assert.equal(await api.listExporters(), transport.response);
  assert.equal(await api.listMetadataProviders(), transport.response);
  assert.equal(await api.getSettings(), transport.response);
});

test('library progress exposes only the payload and independent unsubscribe functions', () => {
  const transport = new Transport();
  const api = createDesktopApi(transport);
  for (const method of ['onRomScanProgress', 'onInspectionProgress', 'onRomEnrichmentProgress'] as const) {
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
