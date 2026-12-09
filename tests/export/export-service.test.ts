import assert from 'node:assert/strict';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { romSources } from '../helpers/rom-sources';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import type { LibraryEntry } from '../../src/shared';
import { SystemExportError, type Exporter } from '../../src/main/plugins/capabilities';
import { ExportInputPreparer, ExportService } from '../../src/main/plugins/export';
import { RetroPieExportValidator } from '../../src/main/plugins/implementations/retropie/retropie-export-validator';
import { withTestDirectory } from '../helpers/test-directory';

function entry(source: string, id: string, filename: string, systemId = 'nes'): LibraryEntry {
  return {
    id,
    source,
    folder: source,
    filename,
    name: filename,
    systemId,
    sourceSystemId: systemId,
    bytes: 1
  };
}

function service(entries: readonly LibraryEntry[], run: Exporter['export']): ExportService {
  const input = new ExportInputPreparer(
    {
      queryLibrary: (query) => ({
        items: entries.slice(query.offset, query.offset + query.limit),
        total: entries.length
      })
    },
    romSources()
  );
  return new ExportService(input, { id: 'test', name: 'Test', export: run }, new RetroPieExportValidator());
}

async function fixture(run: (source: string, options: ExportOptions) => Promise<void>): Promise<void> {
  await withTestDirectory('rh-export-service-', async (root) => {
    const source = path.join(root, 'source');
    await mkdir(source);
    await run(source, {
      systemId: null,
      destination: path.join(root, 'export'),
      includeArtwork: false,
      overrides: {}
    });
  });
}

test('export service resolves every collision before invoking a single-system exporter', async () =>
  fixture(async (source, options) => {
    const first = entry(source, 'first', 'Same.zip');
    const second = entry(source, 'second', 'same.ZIP', 'snes');
    const third = entry(source, 'third', 'Other.zip', 'snes');
    const fourth = entry(source, 'fourth', 'Later.gb', 'gb');
    const calls: string[] = [];
    const workflow = service([first, second, third, fourth], async (system) => {
      calls.push(`start:${system.systemId}`);
      if (system.systemId === 'nes') {
        assert.deepEqual(system.entries, [second, third]);
      } else {
        assert.deepEqual(system.entries, [fourth]);
      }
      assert.equal(system.destination.root, options.destination);
      assert.equal(system.includeArtwork, false);
      await Promise.resolve();
      calls.push(`end:${system.systemId}`);
      return { copied: system.entries.length, warnings: [`Written ${system.systemId}`] };
    });
    const review = await workflow.prepare({ ...options, overrides: { snes: 'nes' } });
    assert.equal(review.validation.exportableRoms, 3);
    assert.equal(review.validation.skippedRoms, 1);
    assert.throws(() => workflow.plan(review, {}), /Resolve all filename collisions/);
    assert.throws(() => workflow.plan(review, { 'roms/nes/same.zip': 'missing' }), /Invalid ROM selection/);
    assert.deepEqual(calls, []);
    const plan = workflow.plan(review, { 'roms/nes/same.zip': second.id });
    assert.deepEqual(plan.systems.map((system) => system.systemId), ['nes', 'gb']);
    assert.deepEqual(calls, []);
    await assert.rejects(readdir(options.destination), { code: 'ENOENT' });
    assert.deepEqual(await workflow.execute(plan), {
      copied: 3,
      skippedRoms: 1,
      warnings: ['Filename collision: roms/nes/same.zip (1 ROMs skipped)', 'Written nes', 'Written gb']
    });
    assert.deepEqual(calls, ['start:nes', 'end:nes', 'start:gb', 'end:gb']);
  }));

test('a layout conflict in a later system prevents any export invocation', async () =>
  fixture(async (source, options) => {
    const later = entry(source, 'later', 'images', 'snes');
    later.metadata = {
      romId: later.id,
      title: '',
      description: '',
      released: '',
      developer: '',
      publisher: '',
      genre: '',
      provider: 'manual',
      providerId: null,
      providerSlug: null,
      artworkId: `${'a'.repeat(64)}.png`
    };
    const workflow = service([entry(source, 'first', 'First.zip'), later], async () => {
      assert.fail('Invalid plan must not reach an exporter');
    });
    const review = await workflow.prepare({ ...options, includeArtwork: true });
    assert.throws(() => workflow.plan(review, {}), /Duplicate export destination: roms\/snes\/images/);
    await assert.rejects(readdir(options.destination), { code: 'ENOENT' });
  }));

test('partial system failures aggregate previously completed systems and stop execution', async () =>
  fixture(async (source, options) => {
    const entries = [
      entry(source, 'first', 'First.zip'),
      entry(source, 'second', 'Second.sfc', 'snes'),
      entry(source, 'third', 'Third.gb', 'gb')
    ];
    const calls: string[] = [];
    const workflow = service(entries, async ({ systemId }) => {
      calls.push(systemId);
      if (systemId === 'snes') {
        throw new SystemExportError(
          { copied: 1, backups: ['roms/snes/partial.bak'] },
          new Error('Write failed')
        );
      }
      return { copied: 2, backups: ['roms/nes/completed.bak'] };
    });
    const plan = workflow.plan(await workflow.prepare(options), {});
    await assert.rejects(workflow.execute(plan), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /Export stopped after 3 file\(s\) written and 1 system\(s\) completed/);
      assert.match(error.message, /Failed system: snes/);
      assert.match(error.message, /Backups: roms\/nes\/completed.bak, roms\/snes\/partial.bak/);
      assert.match(error.message, /Write failed/);
      return true;
    });
    assert.deepEqual(calls, ['nes', 'snes']);
  }));
