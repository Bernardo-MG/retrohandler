import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import type { LibraryApi } from '../../src/contracts/library/library-api';
import { channels } from '../../src/contracts/ipc-channels';
import { createDesktopApi } from '../../src/preload/desktop-api';
import type { IpcTransport } from '../../src/preload/ipc/ipc-client';

class Transport extends EventEmitter implements IpcTransport {
  readonly requests: { channel: string; args: unknown[] }[] = [];
  readonly response = { library: true };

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
  getRomEntryPoints: ['rom'],
  getRomDisks: ['rom'],
  chooseRomLaunchPaths: ['rom'],
  updateRomLaunchPaths: ['rom', [{ relativePath: 'game.nes', label: null }], []],
  chooseRomFolder: [],
  scanRoms: ['folder', 'nes', 'scan'],
  cancelRomScan: ['scan'],
  removeRoms: [['rom']],
  assignRomSystem: ['nes', ['rom']],
  listGameGroups: [],
  createGameGroup: ['Game', ['rom']],
  renameGameGroup: [1, 'New title'],
  setGameGroup: [null, ['rom']],
  removeGameGroup: [1],
  listDatCatalogues: [],
  queryDatGames: [{ datId: 1, search: '', offset: 0, limit: 20 }],
  getDatCoverage: [1],
  getDatGame: [1],
  chooseDatFile: [],
  importDatCatalogue: ['catalogue.dat', 'nes', false],
  assignDatSystem: [1, 'nes'],
  renameDatCatalogue: [1, 'New name'],
  removeDatCatalogue: [1],
  validateCartridge: ['rom', 1],
  validateDatCatalogue: [1, 'match'],
  cancelDatMatching: ['match'],
  getRomValidationSummary: ['rom'],
  getRomMetadata: ['rom'],
  getReferenceCatalogues: [],
  updateRomMetadata: ['rom', { releaseDate: '2000', genres: ['action'] }],
  previewRomMetadata: ['provider', 'rom', 'candidate'],
  applyRomMetadata: ['provider', 'rom', 'candidate', ['title']],
  listRomArtworks: ['rom'],
  listArtworkProviders: [],
  searchRomArtwork: ['provider', { system: 'nes', query: 'Game', type: 'logo' }],
  assignRomArtwork: ['rom', 'boxart', 'image.png'],
  removeRomArtwork: ['rom', 'boxart'],
  enrichRomMetadata: [{ systemId: null, artworkProviderId: 'provider', artworkTypes: ['logo'] }, 'enrich'],
  cancelRomEnrichment: ['enrich']
} satisfies { [K in Exclude<keyof LibraryApi, `on${string}`>]: Parameters<LibraryApi[K]> };

test('library bridge forwards every library request', async () => {
  const transport = new Transport();
  const api = createDesktopApi(transport);
  for (const [method, args] of Object.entries(requests)) {
    const key = method as keyof typeof requests;
    assert.equal(await Reflect.apply(api[key], api, args), transport.response);
    assert.deepEqual(transport.requests.at(-1), { channel: channels[key], args });
  }
  assert.equal(await api.listExporters(), transport.response);
  assert.equal(await api.listMetadataProviders(), transport.response);
  assert.equal(await api.getSettings(), transport.response);
});

test('library progress exposes only the payload and independent unsubscribe functions', () => {
  const transport = new Transport();
  const api = createDesktopApi(transport);
  for (const method of [
    'onLibraryQueryProgress',
    'onRomScanProgress',
    'onRomEnrichmentProgress',
    'onDatMatchingProgress'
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
