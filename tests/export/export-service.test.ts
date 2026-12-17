import assert from 'node:assert/strict';
import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { protectedRoots } from '../helpers/protected-roots';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import type { LibraryEntry } from '../../src/shared';
import { FolderExportError, type Exporter } from '../../src/main/plugins/capabilities';
import { ExportInputPreparer, ExportService } from '../../src/main/plugins/export';
import { RetroPieValidator } from '../../src/main/plugins/implementations/retropie/retropie-validator';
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
      selectExportEntries: (systemId) =>
        entries.filter((entry) => systemId === null || entry.systemId === systemId)
    },
    protectedRoots()
  );
  return new ExportService(input, { id: 'test', name: 'Test', export: run }, new RetroPieValidator());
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

test('export service resolves every collision before invoking a single-folder exporter', async () =>
  fixture(async (source, options) => {
    const first = entry(source, 'first', 'Same.zip');
    const second = entry(source, 'second', 'same.ZIP', 'snes');
    const third = entry(source, 'third', 'Other.zip');
    const fourth = entry(source, 'fourth', 'Later.gb', 'gb');
    const calls: string[] = [];
    const workflow = service([first, second, third, fourth], async (folderExport) => {
      const { folder, entries, destination, includeArtwork } = folderExport;
      calls.push(`start:${folder}`);
      if (folder === 'nes') {
        assert.deepEqual(entries, [second, third]);
      } else {
        assert.deepEqual(entries, [fourth]);
      }
      assert.equal(destination.root, options.destination);
      assert.equal(includeArtwork, false);
      await Promise.resolve();
      calls.push(`end:${folder}`);
      return { copied: entries.length, warnings: [`Written ${folder}`] };
    });
    const review = await workflow.prepare({ ...options, overrides: { snes: 'nes' } });
    assert.equal(review.validation.exportableRoms, 3);
    assert.equal(review.validation.skippedRoms, 1);
    assert.throws(() => workflow.plan(review, {}), /Resolve all filename collisions/);
    assert.throws(() => workflow.plan(review, { 'roms/nes/same.zip': 'missing' }), /Invalid ROM selection/);
    assert.deepEqual(calls, []);
    const plan = workflow.plan(review, { 'roms/nes/same.zip': second.id });
    assert.deepEqual(
      plan.folders.map(({ folder }) => folder),
      ['nes', 'gb']
    );
    assert.deepEqual(
      plan.folders[0].entries.map(({ systemId }) => systemId),
      ['snes', 'nes']
    );
    assert.deepEqual(calls, []);
    await assert.rejects(readdir(options.destination), { code: 'ENOENT' });
    assert.deepEqual(await workflow.execute(plan), {
      copied: 3,
      skippedRoms: 1,
      warnings: ['Filename collision: roms/nes/same.zip (1 ROMs skipped)', 'Written nes', 'Written gb']
    });
    assert.deepEqual(calls, ['start:nes', 'end:nes', 'start:gb', 'end:gb']);
  }));

test('a layout conflict in a later folder prevents any export invocation', async () =>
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

test('partial folder failures aggregate previously completed folders and stop execution', async () =>
  fixture(async (source, options) => {
    const entries = [
      entry(source, 'first', 'First.zip'),
      entry(source, 'second', 'Second.sfc', 'snes'),
      entry(source, 'third', 'Third.gb', 'gb')
    ];
    const calls: string[] = [];
    const workflow = service(entries, async ({ folder }) => {
      calls.push(folder);
      if (folder === 'snes') {
        throw new FolderExportError(
          { copied: 1, backups: ['roms/snes/partial.bak'] },
          new Error('Write failed')
        );
      }
      return { copied: 2, backups: ['roms/nes/completed.bak'] };
    });
    const plan = workflow.plan(await workflow.prepare(options), {});
    await assert.rejects(workflow.execute(plan), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /Export stopped after 3 file\(s\) written and 1 folder\(s\) completed/);
      assert.match(error.message, /Failed folder: snes/);
      assert.match(error.message, /Backups: roms\/nes\/completed.bak, roms\/snes\/partial.bak/);
      assert.match(error.message, /Write failed/);
      return true;
    });
    assert.deepEqual(calls, ['nes', 'snes']);
  }));

test('RetroPie validates all overrides before export, including unused systems', async () =>
  fixture(async (source, options) => {
    const workflow = service([entry(source, 'first', 'First.zip')], async () => {
      assert.fail('Invalid mappings must not reach an exporter');
    });
    for (const folder of ['', '../outside', 'NES', 'nested/nes', 'a b', 'a'.repeat(51), 'con']) {
      for (const systemId of ['nes', 'unused']) {
        await assert.rejects(
          workflow.prepare({ ...options, overrides: { [systemId]: folder } }),
          /Invalid export destination path/
        );
      }
    }
    const valid = await workflow.prepare({
      ...options,
      overrides: { nes: 'a'.repeat(50), unused: 'ok_1' }
    });
    assert.equal(valid.validation.exportableRoms, 1);
    assert.equal([...valid.references.values()][0].folder, 'a'.repeat(50));
    await assert.rejects(readdir(options.destination), { code: 'ENOENT' });
  }));

test('RetroPie validates resolved configuration values before constructing destination paths', () => {
  const game = entry(path.resolve('source'), 'first', 'First.zip');
  for (const folder of ['NES', '../outside', 'nul']) {
    const validator = new RetroPieValidator(undefined, () => ({ nes: folder }));
    assert.throws(() => validator.validate([game], {}), /Invalid export destination path/);
  }
});

test('generic export service passes exporter-defined mapping values unchanged to its validator', async () =>
  fixture(async (source, options) => {
    const game = entry(source, 'first', 'First.zip');
    const input = new ExportInputPreparer({ selectExportEntries: () => [game] }, protectedRoots());
    const mapping = 'Nintendo / NES';
    const workflow = new ExportService(
      input,
      {
        id: 'alternative',
        name: 'Alternative',
        export: async ({ folder }) => {
          assert.equal(folder, 'target');
          return { copied: 1 };
        }
      },
      {
        validate: (entries, overrides) => {
          assert.deepEqual(overrides, { nes: mapping });
          return {
            references: new Map([['First.zip', { folder: 'target', entries }]]),
            validation: { exportableRoms: 1, skippedRoms: 0, warnings: [], collisions: [] }
          };
        },
        validateFolderExport: ({ folder }) => assert.equal(folder, 'target')
      }
    );
    const selection = await workflow.prepare({ ...options, overrides: { nes: mapping } });
    assert.equal((await workflow.execute(workflow.plan(selection, {}))).copied, 1);
  }));

test('export groups use destination folders without changing library system IDs', async () =>
  fixture(async (source, options) => {
    const game = entry(source, 'dos-game', 'Game.zip', 'dos');
    const calls: string[] = [];
    const workflow = service([game], async ({ folder, entries }) => {
      calls.push(folder);
      assert.deepEqual(entries, [game]);
      assert.equal(entries[0].systemId, 'dos');
      assert.equal(entries[0].sourceSystemId, 'dos');
      return { copied: 1 };
    });
    const review = await workflow.prepare({ ...options, systemId: 'dos' });
    assert.equal(review.references.get('roms/pc/game.zip')?.folder, 'pc');
    const plan = workflow.plan(review, {});
    assert.deepEqual(
      plan.folders.map(({ folder }) => folder),
      ['pc']
    );
    assert.equal((await workflow.execute(plan)).copied, 1);
    assert.deepEqual(calls, ['pc']);
  }));
