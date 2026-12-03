import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, realpath, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { ExportService, type ExportLibrary } from '../../src/main/plugins/export';
import { registryOf } from '../helpers/registry';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import type { FileOperation } from '../../src/main/components/file-operations/file-operation';
import { FileOperationPlanner } from '../../src/main/components/file-operations/file-operation-planner';
import type { Exporter } from '../../src/main/plugins/capabilities';
import { PreparedExport } from '../../src/main/plugins/export/prepared-export';
import type { ExportDefinition } from '../../src/main/plugins/capabilities/export-definition';
import { RetroPieLayout } from '../../src/main/plugins/implementations/retropie/retropie-layout';
import { RetroPieExporter } from '../../src/main/plugins/implementations/retropie/retropie-exporter';
import { createTestImageCache } from '../helpers/image-cache';

const optionsFor = (destination: string): ExportOptions => ({
  source: null,
  destination,
  includeArtwork: false,
  overrides: {}
});
const libraryFor = (entries: LibraryEntry[]): ExportLibrary => ({
  queryLibrary: async (query) => ({
    items: entries.slice(query.offset, query.offset + query.limit),
    total: entries.length
  })
});
const game = (source: string, relativePath: string): LibraryEntry => ({
  id: relativePath,
  source,
  relativePath,
  name: relativePath,
  system: 'Nintendo Entertainment System',
  extension: '.zip',
  bytes: 4
});

async function fixture(
  run: (root: string, source: string, destination: string) => Promise<void>
): Promise<void> {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'rh-exporter-')));
  const source = path.join(root, 'source');
  try {
    await mkdir(source);
    await run(root, source, path.join(root, 'destination'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('RetroPie system mapping respects own overrides and rejects invalid destinations', () => {
  const entry = { system: 'Nintendo Entertainment System', relativePath: 'Game.zip' };
  assert.deepEqual(new RetroPieLayout({}).resolveRomDestination(entry), {
    system: 'nes',
    filename: 'Game.zip',
    relativeDestination: 'roms/nes/Game.zip'
  });
  assert.deepEqual(
    new RetroPieLayout({ 'Nintendo Entertainment System': 'custom' }).resolveRomDestination(entry),
    {
      system: 'custom',
      filename: 'Game.zip',
      relativeDestination: 'roms/custom/Game.zip'
    }
  );
  assert.deepEqual(
    new RetroPieLayout(Object.create({ Unknown: 'nes' })).resolveRomDestination({
      ...entry,
      system: 'Unknown'
    }),
    { warning: 'Unmapped system: Unknown' }
  );
  assert.deepEqual(new RetroPieLayout({}).resolveRomDestination({ ...entry, system: 'constructor' }), {
    warning: 'Unmapped system: constructor'
  });
  assert.deepEqual(
    new RetroPieLayout({ 'Nintendo Entertainment System': 'con' }).resolveRomDestination(entry),
    { system: 'con', filename: 'Game.zip', relativeDestination: 'roms/con/Game.zip' }
  );
  for (const invalid of ['', '../escape', 'NES', 'a'.repeat(51)]) {
    assert.deepEqual(
      new RetroPieLayout({ 'Nintendo Entertainment System': invalid }).resolveRomDestination(entry),
      { warning: 'Unmapped system: Nintendo Entertainment System' }
    );
  }
});

test('RetroPie ROM layout flattens filenames and reports unsupported formats and names', () => {
  const layout = new RetroPieLayout({});
  const entry = { system: 'Nintendo Entertainment System', relativePath: 'subdir/Game.zip' };
  const expected = { system: 'nes', filename: 'Game.zip', relativeDestination: 'roms/nes/Game.zip' };
  assert.deepEqual(layout.resolveRomDestination(entry), expected);
  assert.deepEqual(layout.resolveRomDestination({ ...entry, relativePath: 'subdir\\Game.zip' }), expected);
  assert.match(
    (layout.resolveRomDestination({ ...entry, system: 'Unknown' }) as { warning: string }).warning,
    /Unmapped system/
  );
  assert.match(
    (layout.resolveRomDestination({ ...entry, relativePath: 'Game.7Z' }) as { warning: string }).warning,
    /compatibility/
  );
  assert.match(
    (layout.resolveRomDestination({ ...entry, relativePath: 'Game\u0001.zip' }) as { warning: string })
      .warning,
    /Unsupported filename/
  );
  assert.deepEqual(layout.resolveRomDestination({ ...entry, relativePath: 'Game?.zip' }), {
    system: 'nes',
    filename: 'Game?.zip',
    relativeDestination: 'roms/nes/Game?.zip'
  });
});

test('the export workflow accepts an independent strategy and owns the validated destination and fingerprint', async () =>
  fixture(async (_, source, destination) => {
    const entries = [game(source, 'Game.zip')];
    const options = optionsFor(destination);
    let operations: FileOperation[] = [];
    const exporter: Exporter = {
      id: 'test-exporter',
      name: 'Test exporter',
      async prepareDefinition(received, receivedOptions) {
        assert.deepEqual(received, entries);
        assert.equal(receivedOptions.destination.root, destination);
        assert.deepEqual(
          { includeArtwork: receivedOptions.includeArtwork, overrides: receivedOptions.overrides },
          { includeArtwork: false, overrides: {} }
        );
        const operation = await new FileOperationPlanner(receivedOptions.destination).planGeneratedFile({
          relativeDestination: 'index.json',
          maxBytes: 100,
          generate: () => Buffer.from('{}')
        });
        operations = [operation];
        return {
          entries: [
            { source: path.join(source, 'Game.zip'), relativeDestination: 'Game.zip', size: 4, kind: 'rom' },
            { kind: 'gamelist', operation }
          ],
          systems: [],
          warnings: [],
          skippedRoms: 0
        };
      }
    };
    const service = new ExportService(
      libraryFor(entries),
      registryOf(exporter, { ...exporter, id: 'alternate' })
    );
    const plan = await service.preview('test-exporter', options);
    const alternate = await service.preview('alternate', options);
    assert.notEqual(alternate.fingerprint, plan.fingerprint);
    await assert.rejects(service.execute('alternate', options, plan.fingerprint), /preview changed/);
    await assert.rejects(service.preview('missing', options), /Unknown exporter/);
    assert.equal(plan.destination, destination);
    // Check the complete approval payload independently of PreparedExport.
    const { fingerprint, ...approvedPlan } = plan;
    const versions = operations.map(({ relativeDestination, previousHash, outputHash, maxBytes }) => ({
      relativeDestination,
      previousHash,
      outputHash,
      maxBytes
    }));
    assert.equal(
      fingerprint,
      createHash('sha256')
        .update(JSON.stringify({ exporterId: 'test-exporter', options, plan: approvedPlan, versions }))
        .digest('hex')
    );
    assert.equal(plan.bytes, 2);
    assert.equal(operations[0].relativeDestination, 'index.json');
    assert.equal(plan.files[1].size, 2);
    assert.equal(plan.files[1].action, 'create');
    await assert.rejects(readdir(destination));
    assert.deepEqual(await service.execute('test-exporter', options, plan.fingerprint), { copied: 1 });
    assert.equal(await readFile(path.join(destination, 'index.json'), 'utf8'), '{}');
    await assert.rejects(readFile(path.join(destination, 'Game.zip')));
  }));

test('overlapping destinations are rejected before invoking the strategy', async () =>
  fixture(async (_, source) => {
    let called = false;
    const exporter: Exporter = {
      id: 'test-exporter',
      name: 'Test exporter',
      async prepareDefinition() {
        called = true;
        throw new Error('unexpected');
      }
    };
    const service = new ExportService(libraryFor([]), registryOf(exporter));
    await assert.rejects(
      service.preview('test-exporter', { ...optionsFor(path.join(source, 'export')), source }),
      /overlaps/
    );
    assert.equal(called, false);
  }));

test('RetroPie strategy returns references separately from executable operations', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const entries = [game(source, 'Game.zip')];
    const exporter = new RetroPieExporter(createTestImageCache(path.join(root, 'cache')));
    const definition = await exporter.prepareDefinition(entries, {
      destination: new FileDestination(destination),
      includeArtwork: false,
      overrides: {}
    });
    assert.deepEqual(
      definition.entries.map((file) => file.kind),
      ['rom', 'gamelist']
    );
    assert.deepEqual(
      definition.entries.flatMap((entry) => 'operation' in entry ? [entry.operation.relativeDestination] : []),
      ['roms/nes/gamelist.xml']
    );
    assert.equal(definition.skippedRoms, 0);
    await assert.rejects(readdir(destination));
  }));

test('one export service rejects concurrent execution and releases its lock after success', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const entries = [game(source, 'Game.zip')];
    const options = optionsFor(destination);
    const target = new RetroPieExporter(createTestImageCache(path.join(root, 'cache')));
    let block = false;
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const exporter: Exporter = {
      id: 'test-exporter',
      name: 'Test exporter',
      async prepareDefinition(items, opts) {
        if (block) {
          entered();
          await gate;
        }
        return target.prepareDefinition(items, opts);
      }
    };
    const service = new ExportService(libraryFor(entries), registryOf(exporter));
    const plan = await service.preview('test-exporter', options);
    block = true;
    const running = service.execute('test-exporter', options, plan.fingerprint);
    try {
      await started;
      await assert.rejects(
        service.execute('test-exporter', options, plan.fingerprint),
        /Another configuration export is running/
      );
      // A separate service can execute a different destination without sharing the lock.
      const independent = new ExportService(libraryFor(entries), registryOf(target));
      const otherOptions = optionsFor(path.join(root, 'other-destination'));
      const otherPreview = await independent.preview('retropie', otherOptions);
      assert.deepEqual(await independent.execute('retropie', otherOptions, otherPreview.fingerprint), {
        copied: 1
      });
    } finally {
      block = false;
      release();
      await running;
    }
    assert.deepEqual(await running, { copied: 1 });
    const repeat = await service.preview('test-exporter', options);
    assert.deepEqual(await service.execute('test-exporter', options, repeat.fingerprint), { copied: 0 });
  }));

test('the export service releases its execution lock after a preparation failure', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const target = new RetroPieExporter(createTestImageCache(path.join(root, 'cache')));
    let fail = false;
    const exporter: Exporter = {
      id: 'test-exporter',
      name: 'Test exporter',
      async prepareDefinition(items, options) {
        if (fail) throw new Error('Preparation failed');
        return target.prepareDefinition(items, options);
      }
    };
    const service = new ExportService(libraryFor([game(source, 'Game.zip')]), registryOf(exporter));
    const options = optionsFor(destination);
    const preview = await service.preview('test-exporter', options);
    fail = true;
    await assert.rejects(
      service.execute('test-exporter', options, preview.fingerprint),
      /Preparation failed/
    );
    await assert.rejects(readdir(destination));
    fail = false;
    assert.deepEqual(await service.execute('test-exporter', options, preview.fingerprint), { copied: 1 });
  }));

test('export finalization derives preview entries and rejects duplicate destinations', async () =>
  fixture(async (_, source, destination) => {
    const options = optionsFor(destination);
    const scope = new FileDestination(destination);
    const operation = await new FileOperationPlanner(scope).planGeneratedFile({
      relativeDestination: 'index.json',
      maxBytes: 100,
      generate: () => Buffer.from('new')
    });
    const rom = {
      source: path.join(source, 'Game.zip'),
      relativeDestination: 'Game.zip',
      size: 4,
      kind: 'rom' as const
    };
    const definition: ExportDefinition = {
      entries: [rom, { kind: 'gamelist', operation }],
      systems: [],
      warnings: [],
      skippedRoms: 0
    };
    const prepared = PreparedExport.fromDefinition('test-exporter', definition, options, scope);
    assert.deepEqual(prepared.operations, [operation]);
    assert.deepEqual(prepared.plan.files, [
      rom,
      { source: '', relativeDestination: 'index.json', size: 3, kind: 'gamelist', action: 'create' }
    ]);
    const conflict = {
      kind: 'gamelist' as const,
      source: '',
      relativeDestination: 'blocked.xml',
      size: 0,
      conflict: 'Existing destination conflict'
    };
    const blocked = PreparedExport.fromDefinition(
      'test-exporter',
      { ...definition, entries: [rom, conflict] },
      options,
      scope
    );
    assert.deepEqual(blocked.operations, []);
    assert.deepEqual(blocked.plan.conflicts, ['blocked.xml: Existing destination conflict']);
    assert.throws(
      () => blocked.assertApprovedForExecution(blocked.plan.fingerprint),
      /Resolve destination conflicts/
    );
    assert.throws(
      () =>
        PreparedExport.fromDefinition(
          'test-exporter',
          { ...definition, entries: [...definition.entries, { ...rom, relativeDestination: 'game.zip' }] },
          options,
          scope
        ),
      /Duplicate export destination/
    );
    assert.throws(
      () =>
        PreparedExport.fromDefinition(
          'test-exporter',
          { ...definition, entries: [...definition.entries, { kind: 'gamelist', operation }] },
          options,
          scope
        ),
      /Duplicate export destination/
    );
    // Deliberately malformed third-party definitions must not bypass the runtime checks.
    const invalidRom = { ...definition, entries: [{ ...rom, operation }] } as unknown as ExportDefinition;
    assert.throws(
      () => PreparedExport.fromDefinition('test-exporter', invalidRom, options, scope),
      /ROM reference cannot be an export operation/
    );
    const missingWrite = {
      ...definition,
      entries: [{ ...rom, kind: 'gamelist' }, conflict]
    } as unknown as ExportDefinition;
    assert.throws(
      () => PreparedExport.fromDefinition('test-exporter', missingWrite, options, scope),
      /Export operation missing/
    );
    await assert.rejects(readdir(destination));
  }));

test('library pagination uses actual returned counts and never skips short pages', async () =>
  fixture(async (_, source, destination) => {
    const entries = Array.from({ length: 5 }, (_, i) => game(source, `${i}.zip`));
    const offsets: number[] = [];
    const library: ExportLibrary = {
      async queryLibrary(query) {
        offsets.push(query.offset);
        return { items: entries.slice(query.offset, query.offset + 2), total: entries.length };
      }
    };
    let received: readonly LibraryEntry[] = [];
    const exporter: Exporter = {
      id: 'test-exporter',
      name: 'Test exporter',
      async prepareDefinition(items) {
        received = items;
        return { entries: [], systems: [], warnings: [], skippedRoms: items.length };
      }
    };
    await new ExportService(library, registryOf(exporter)).preview('test-exporter', optionsFor(destination));
    assert.deepEqual(received, entries);
    assert.deepEqual(offsets, [0, 2, 4]);
  }));

test('library pagination rejects oversized or stalled results', async () =>
  fixture(async (_, source, destination) => {
    const item = game(source, 'Game.zip');
    const oversized: ExportLibrary = { queryLibrary: async () => ({ items: [item], total: 250001 }) };
    const stalled: ExportLibrary = { queryLibrary: async () => ({ items: [], total: 1 }) };
    const exporter: Exporter = {
      id: 'test-exporter',
      name: 'Test exporter',
      async prepareDefinition() {
        throw new Error('Strategy must not run');
      }
    };
    await assert.rejects(
      new ExportService(oversized, registryOf(exporter)).preview('test-exporter', optionsFor(destination)),
      /Library changed during export preview/
    );
    await assert.rejects(
      new ExportService(stalled, registryOf(exporter)).preview('test-exporter', optionsFor(destination)),
      /Library changed during export preview/
    );
  }));

test('RetroPie layout consistently resolves references and target paths for the same system', () => {
  const layout = new RetroPieLayout({ Custom: 'custom' });
  assert.deepEqual(layout.resolveRomDestination({ system: 'Custom', relativePath: 'nested/Game.zip' }), {
    system: 'custom',
    filename: 'Game.zip',
    relativeDestination: 'roms/custom/Game.zip'
  });
  assert.equal(layout.artworkDestination('custom', 'cover.png'), 'roms/custom/images/cover.png');
  assert.equal(layout.gameListDestination('custom'), 'roms/custom/gamelist.xml');
  assert.equal(layout.romReference('Game.zip'), './Game.zip');
  assert.equal(layout.artworkReference('cover.png'), './images/cover.png');
  assert.equal(layout.normalizeGameReference('~/RetroPie/roms/custom/Game.zip', 'custom'), 'Game.zip');
  assert.equal(layout.normalizeGameReference('/home/pi/RetroPie/roms/nes/Game.zip', 'custom'), null);
  assert.equal(layout.normalizeGameReference('../Game.zip', 'custom'), null);
});

test('concurrent definitions from one RetroPie exporter keep their layout and files independent', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'First.zip'), 'data');
    await writeFile(path.join(source, 'Second.zip'), 'data');
    const exporter = new RetroPieExporter(createTestImageCache(path.join(root, 'cache')));
    const otherDestination = path.join(root, 'other-destination');
    const [first, second] = await Promise.all([
      exporter.prepareDefinition([game(source, 'First.zip')], {
        destination: new FileDestination(destination),
        includeArtwork: false,
        overrides: { 'Nintendo Entertainment System': 'first' }
      }),
      exporter.prepareDefinition([game(source, 'Second.zip')], {
        destination: new FileDestination(otherDestination),
        includeArtwork: false,
        overrides: { 'Nintendo Entertainment System': 'second' }
      })
    ]);
    assert.deepEqual(
      first.entries.map((entry) =>
        'operation' in entry ? entry.operation.relativeDestination : entry.relativeDestination
      ),
      ['roms/first/First.zip', 'roms/first/gamelist.xml']
    );
    assert.deepEqual(
      second.entries.map((entry) =>
        'operation' in entry ? entry.operation.relativeDestination : entry.relativeDestination
      ),
      ['roms/second/Second.zip', 'roms/second/gamelist.xml']
    );
    assert.deepEqual(
      first.entries.flatMap((entry) => 'operation' in entry ? [entry.operation.relativeDestination] : []),
      ['roms/first/gamelist.xml']
    );
    assert.deepEqual(
      second.entries.flatMap((entry) => 'operation' in entry ? [entry.operation.relativeDestination] : []),
      ['roms/second/gamelist.xml']
    );
    assert.deepEqual(first.warnings, []);
    assert.deepEqual(second.warnings, []);
    await assert.rejects(readdir(destination));
    await assert.rejects(readdir(otherDestination));
  }));
