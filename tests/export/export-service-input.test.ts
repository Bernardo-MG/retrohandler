import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import type { LibraryEntry } from '../../src/shared';
import { Registry } from '../../src/main/components/registry';
import type { Exporter } from '../../src/main/plugins/capabilities/exporter';
import { ExportService, type ExportLibrary } from '../../src/main/plugins/export';

function serviceFor(library: ExportLibrary): ExportService {
  const exporters = new Registry<Exporter>();
  exporters.register({
    id: 'test-exporter',
    name: 'Test exporter',
    async prepareDefinition() {
      assert.fail('Exporter must not run for invalid input');
    }
  });
  return new ExportService(library, exporters);
}

function optionsFor(destination: string): ExportOptions {
  return { source: null, destination, includeArtwork: false, overrides: {} };
}

function game(source: string): LibraryEntry {
  return {
    id: source,
    source,
    name: 'Game',
    system: 'Nintendo Entertainment System',
    relativePath: 'Game.zip',
    extension: '.zip',
    bytes: 4
  };
}

test('export input validation precedes library access and preserves the unknown-exporter error', async () => {
  const service = serviceFor({
    queryLibrary() {
      assert.fail('Invalid input must not query the library');
    }
  });
  const options = optionsFor(path.resolve('destination'));
  const invalidDestination = { ...options, destination: 'relative' };
  await assert.rejects(service.preview('missing', invalidDestination), /Unknown exporter: missing\./);
  await assert.rejects(service.preview('test-exporter', invalidDestination), /absolute destination folder/);
  await assert.rejects(
    service.preview('test-exporter', { ...options, source: 'relative' }),
    /Invalid collection/
  );
  for (const overrides of [null, [], 'invalid']) {
    const invalid = { ...options, overrides } as unknown as ExportOptions;
    await assert.rejects(service.preview('test-exporter', invalid), /Invalid export options/);
  }
  const invalidArtwork = { ...options, includeArtwork: 'yes' } as unknown as ExportOptions;
  await assert.rejects(service.preview('test-exporter', invalidArtwork), /Invalid export options/);
});

test('export input protects every indexed collection across short pages', async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'rh-export-input-')));
  try {
    const first = path.join(root, 'first');
    const second = path.join(root, 'second');
    await mkdir(first);
    await mkdir(second);
    const entries = [game(first), game(second)];
    const offsets: number[] = [];
    const service = serviceFor({
      queryLibrary(query) {
        offsets.push(query.offset);
        assert.equal(query.source, null);
        return { items: entries.slice(query.offset, query.offset + 1), total: entries.length };
      }
    });
    const destination = path.join(second, 'export');
    await assert.rejects(
      service.preview('test-exporter', optionsFor(destination)),
      /overlaps a ROM collection/
    );
    assert.deepEqual(offsets, [0, 1]);
    await assert.rejects(stat(destination), { code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
