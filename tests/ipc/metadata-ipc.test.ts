import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channels } from '../../src/contracts/ipc-channels';
import type { MetadataProvider } from '../../src/main/plugins/capabilities';
import { registryOf } from '../helpers/registry';
import { metadataIpc } from '../helpers/metadata-ipc';

test('metadata search validates requests and resolves the selected provider', async () => {
  const provider: MetadataProvider = {
    id: 'catalogue',
    name: 'Catalogue',
    search: async (request) => {
      assert.deepEqual(request, { query: 'Game', system: 'nes' });
      return [{ id: 'record', title: 'Game', released: '', slug: null }];
    },
    getMetadata: async () => null
  };
  const invoke = metadataIpc(registryOf(provider));
  assert.deepEqual(await invoke(channels.listMetadataProviders), [{ id: 'catalogue', name: 'Catalogue' }]);
  assert.deepEqual(await invoke(channels.searchMetadata, 'catalogue', 'Game', 'nes'), [
    { id: 'record', title: 'Game', released: '', slug: null }
  ]);
  await assert.rejects(
    invoke(channels.searchMetadata, 'missing', 'Game', 'nes'),
    /Unknown metadata provider/
  );
  await assert.rejects(invoke(channels.searchMetadata, 'catalogue', 1, 'nes'), /Invalid metadata search/);
  await assert.rejects(
    invoke(channels.searchMetadata, 'catalogue', 'Game', '../nes'),
    /Invalid metadata search/
  );
});
