import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { createDesktopApi } from '../../src/preload/desktop-api';
import type { IpcTransport } from '../../src/preload/ipc/ipc-client';
import type { DesktopApi } from '../../src/desktop-api';

class FakeTransport extends EventEmitter implements IpcTransport {
  readonly requests: { channel: string; args: unknown[] }[] = [];
  readonly response = { result: 'backend response' };

  async invoke(channel: string, ...args: unknown[]): Promise<unknown> {
    this.requests.push({ channel, args });
    return this.response;
  }
}

const requests: [keyof DesktopApi, string, unknown[]][] = [
  ['getSystemConfiguration', 'systems:get', []],
  ['saveSystemConfiguration', 'systems:save', ['catalogue']],
  ['resetSystemConfiguration', 'systems:reset', []],
  ['listPluginConfigurations', 'plugins:list-configurations', []],
  ['listExporters', 'plugins:list-exporters', []],
  ['listMetadataProviders', 'plugins:list-metadata-providers', []],
  ['listArtworkProviders', 'plugins:list-artwork-providers', []],
  ['getPluginConfiguration', 'plugins:get-configuration', ['launchbox']],
  ['savePluginConfiguration', 'plugins:save-configuration', ['libretro', { nes: 'Nintendo NES' }]],
  ['resetPluginConfiguration', 'plugins:reset-configuration', ['retropie']],
  ['getSettings', 'settings:get', []],
  ['saveSettings', 'settings:save', ['patch']],
  ['resetSettings', 'settings:reset', []],
  ['getStorageInfo', 'settings:storage', []],
  ['cleanupArtworkCache', 'settings:cleanup-artwork', []],
  ['bulkAssignSystem', 'library:bulk-system', ['selection', 'systemOverride']],
  ['chooseExportFolder', 'export:choose', []],
  ['prepareExport', 'export:prepare', ['retropie', 'options']],
  ['runExport', 'export:run', ['preparation', 'selections']],
  ['discardExport', 'export:discard', ['preparation']],
  ['listMetadataCatalogueProviders', 'metadata:catalogue-providers', []],
  ['getMetadataCatalogueStatus', 'metadata:catalogue-status', ['provider']],
  ['refreshMetadataCatalogue', 'metadata:catalogue-refresh', ['provider', 'job']],
  ['cancelMetadataCatalogueUpdate', 'metadata:catalogue-cancel', ['job']],
  ['searchMetadata', 'metadata:search', ['launchbox', 'query', 'system']],
  ['applyMetadataCandidate', 'metadata:apply', ['launchbox', 'target', 'id']],
  ['findArtwork', 'artwork:find', ['libretro', { system: 'nes', title: 'Game' }]],
  ['searchCovers', 'artwork:search-covers', ['libretro', 'system', 'query', 'Custom Territory']],
  ['metadataSave', 'metadata:save', ['target', 'data']],
  [
    'enrichCollection',
    'library:enrich',
    [{ systemId: null, metadataProviderId: 'launchbox', artworkProviderId: 'libretro' }, 'job']
  ],
  ['cancelEnrichment', 'library:enrich-cancel', ['job']],
  ['importDat', 'dat:import', []],
  ['identifySystem', 'identity:run', ['systemId', 'jobId']],
  ['cancelIdentification', 'identity:cancel', ['jobId']],
  ['chooseRomFolder', 'roms:choose-folder', []],
  ['scanIndexedFolder', 'roms:scan-indexed', ['folder', 'nes', 'jobId']],
  ['listRomSources', 'library:rom-sources', []],
  ['queryLibrary', 'library:query', ['query']],
  ['listSystems', 'library:systems', []],
  ['removeRomSource', 'library:remove', ['source']],
  ['cancelScan', 'roms:cancel', ['jobId']]
];

const progress: [keyof DesktopApi, string][] = [
  ['onEnrichmentProgress', 'library:enrich-progress'],
  ['onMetadataCatalogueProgress', 'metadata:catalogue-progress'],
  ['onIdentificationProgress', 'identity:progress'],
  ['onScanProgress', 'roms:progress']
];

test('the bridge exposes exactly the existing desktop methods and forwards requests unchanged', async () => {
  const transport = new FakeTransport();
  const api = createDesktopApi(transport);
  const expected = [...requests, ...progress].map(([method]) => method).sort();
  assert.deepEqual(Object.keys(api).sort(), expected);
  for (const [method, channel, args] of requests) {
    assert.equal(await Reflect.apply(api[method], api, args), transport.response);
    assert.deepEqual(transport.requests.at(-1), { channel, args });
  }
});

test('progress subscriptions expose only payloads and unsubscribe only their own listener', () => {
  const transport = new FakeTransport();
  const api = createDesktopApi(transport);
  for (const [method, channel] of progress) {
    const received: unknown[][] = [];
    const listener = (...args: unknown[]) => received.push(args);
    const unsubscribe = Reflect.apply(api[method], api, [listener]);
    const other = Reflect.apply(api[method], api, [listener]);
    const payload = { completed: 1 };
    transport.emit(channel, { sender: 'private' }, payload);
    assert.deepEqual(received, [[payload], [payload]]);
    unsubscribe();
    unsubscribe();
    transport.emit(channel, { sender: 'private' }, payload);
    assert.equal(received.length, 3);
    assert.equal(transport.listenerCount(channel), 1);
    other();
    assert.equal(transport.listenerCount(channel), 0);
  }
});
