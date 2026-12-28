import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listPlugins } from '../../src/main/plugins/plugin-info';

test('plugin discovery combines registered capabilities and configuration by identity', () => {
  const metadata = { id: 'metadata', name: 'Metadata', description: 'Game information' };
  const artwork = { id: 'artwork', name: 'Artwork', description: 'Game images' };
  const configuration = { id: 'configuration', name: 'Configuration' };
  assert.deepEqual(
    listPlugins({ metadata: [metadata], artwork: [artwork], export: [], 'metadata-catalogue': [metadata] }, [
      metadata,
      configuration
    ]),
    [
      { ...metadata, capabilities: ['metadata', 'metadata-catalogue'], configurable: true },
      { ...artwork, capabilities: ['artwork'], configurable: false },
      { ...configuration, description: '', capabilities: [], configurable: true }
    ]
  );
});
