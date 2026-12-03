import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, realpath, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { prepareExportInput, type ExportLibrary } from '../../src/main/plugins/export/export-input';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import { FileOperationPlanner } from '../../src/main/components/file-operations/file-operation-planner';
import { PreparedExport } from '../../src/main/plugins/export/prepared-export';
import type { ExportDefinition } from '../../src/main/plugins/export/export-definition';
import { RetroPieDefinitionBuilder } from '../../src/main/plugins/implementations/retropie/retropie-definition-builder';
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

test('a prepared filesystem export supports independent output and binds approval to its identity', async () =>
  fixture(async (_, source, destination) => {
    const entries = [game(source, 'Game.zip')];
    const options = optionsFor(destination);
    const input = await prepareExportInput(libraryFor(entries), options);
    assert.deepEqual(input.entries, entries);
    assert.equal(input.destination.root, destination);
    const operation = await new FileOperationPlanner(input.destination).planGeneratedFile({
      relativeDestination: 'index.json',
      maxBytes: 100,
      generate: () => Buffer.from('{}')
    });
    const definition: ExportDefinition = {
      entries: [
        { source: path.join(source, 'Game.zip'), relativeDestination: 'Game.zip', size: 4, kind: 'rom' },
        { kind: 'gamelist', operation }
      ],
      systems: [],
      warnings: [],
      skippedRoms: 0
    };
    const prepared = PreparedExport.fromDefinition('test-exporter', definition, options, input.destination);
    const alternate = PreparedExport.fromDefinition('alternate', definition, options, input.destination);
    const plan = prepared.plan;
    assert.notEqual(alternate.plan.fingerprint, plan.fingerprint);
    await assert.rejects(alternate.execute(plan.fingerprint), /preview changed/);
    assert.equal(plan.destination, destination);
    // Check the complete approval payload independently of PreparedExport.
    const { fingerprint, ...approvedPlan } = plan;
    const versions = prepared.operations.map(({ relativeDestination, previousHash, outputHash, maxBytes }) => ({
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
    assert.equal(operation.relativeDestination, 'index.json');
    assert.equal(plan.files[1].size, 2);
    assert.equal(plan.files[1].action, 'create');
    await assert.rejects(readdir(destination));
    assert.deepEqual(await prepared.execute(plan.fingerprint), { copied: 1 });
    assert.equal(await readFile(path.join(destination, 'index.json'), 'utf8'), '{}');
    await assert.rejects(readFile(path.join(destination, 'Game.zip')));
  }));

test('overlapping destinations are rejected before invoking the target layout', async () =>
  fixture(async (root, source) => {
    let called = false;
    const exporter = new RetroPieExporter(
      libraryFor([]),
      createTestImageCache(path.join(root, 'cache')),
      () => {
        called = true;
        throw new Error('unexpected');
      }
    );
    await assert.rejects(
      exporter.preview({ ...optionsFor(path.join(source, 'export')), source }),
      /overlaps/
    );
    assert.equal(called, false);
  }));

test('RetroPie definition contains references separately from executable operations', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const entries = [game(source, 'Game.zip')];
    const definition = await RetroPieDefinitionBuilder.build(
      createTestImageCache(path.join(root, 'cache')),
      { destination: new FileDestination(destination), includeArtwork: false, overrides: {} },
      new RetroPieLayout({}),
      entries
    );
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

test('one exporter rejects concurrent execution and releases its lock after success', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const entries = [game(source, 'Game.zip')];
    const options = optionsFor(destination);
    const library = libraryFor(entries);
    let block = false;
    let entered!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const artwork = createTestImageCache(path.join(root, 'cache'));
    const exporter = new RetroPieExporter(
      {
        async queryLibrary(query) {
          if (block) {
            entered();
            await gate;
          }
          return library.queryLibrary(query);
        }
      },
      artwork
    );
    const plan = await exporter.preview(options);
    block = true;
    const running = exporter.execute(options, plan.fingerprint);
    try {
      await started;
      await assert.rejects(
        exporter.execute(options, plan.fingerprint),
        /Another configuration export is running/
      );
      // A separate exporter can execute a different destination without sharing the instance lock.
      const independent = new RetroPieExporter(library, artwork);
      const otherOptions = optionsFor(path.join(root, 'other-destination'));
      const otherPreview = await independent.preview(otherOptions);
      assert.deepEqual(await independent.execute(otherOptions, otherPreview.fingerprint), { copied: 1 });
    } finally {
      block = false;
      release();
      await running;
    }
    assert.deepEqual(await running, { copied: 1 });
    const repeat = await exporter.preview(options);
    assert.deepEqual(await exporter.execute(options, repeat.fingerprint), { copied: 0 });
  }));

test('the exporter releases its execution lock after a preparation failure', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const library = libraryFor([game(source, 'Game.zip')]);
    let fail = false;
    const exporter = new RetroPieExporter(
      {
        async queryLibrary(query) {
          if (fail) throw new Error('Preparation failed');
          return library.queryLibrary(query);
        }
      },
      createTestImageCache(path.join(root, 'cache'))
    );
    const options = optionsFor(destination);
    const preview = await exporter.preview(options);
    fail = true;
    await assert.rejects(exporter.execute(options, preview.fingerprint), /Preparation failed/);
    await assert.rejects(readdir(destination));
    fail = false;
    assert.deepEqual(await exporter.execute(options, preview.fingerprint), { copied: 1 });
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
    const input = await prepareExportInput(library, optionsFor(destination));
    assert.deepEqual(input.entries, entries);
    assert.deepEqual(offsets, [0, 2, 4]);
  }));

test('library pagination rejects oversized or stalled results', async () =>
  fixture(async (_, source, destination) => {
    const item = game(source, 'Game.zip');
    const oversized: ExportLibrary = { queryLibrary: async () => ({ items: [item], total: 250001 }) };
    const stalled: ExportLibrary = { queryLibrary: async () => ({ items: [], total: 1 }) };
    await assert.rejects(
      prepareExportInput(oversized, optionsFor(destination)),
      /Library changed during export preview/
    );
    await assert.rejects(
      prepareExportInput(stalled, optionsFor(destination)),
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

test('concurrent previews from one RetroPie exporter keep their layout and files independent', async () =>
  fixture(async (root, source, destination) => {
    const otherSource = path.join(root, 'other-source');
    await mkdir(otherSource);
    await writeFile(path.join(source, 'First.zip'), 'data');
    await writeFile(path.join(otherSource, 'Second.zip'), 'data');
    const entries = [game(source, 'First.zip'), game(otherSource, 'Second.zip')];
    const exporter = new RetroPieExporter(
      {
        async queryLibrary(query) {
          const selected = entries.filter((entry) => !query.source || entry.source === query.source);
          return { items: selected.slice(query.offset, query.offset + query.limit), total: selected.length };
        }
      },
      createTestImageCache(path.join(root, 'cache'))
    );
    const otherDestination = path.join(root, 'other-destination');
    const [first, second] = await Promise.all([
      exporter.preview({
        ...optionsFor(destination),
        source,
        overrides: { 'Nintendo Entertainment System': 'first' }
      }),
      exporter.preview({
        ...optionsFor(otherDestination),
        source: otherSource,
        overrides: { 'Nintendo Entertainment System': 'second' }
      })
    ]);
    assert.deepEqual(
      first.files.map((file) => file.relativeDestination),
      ['roms/first/First.zip', 'roms/first/gamelist.xml']
    );
    assert.deepEqual(
      second.files.map((file) => file.relativeDestination),
      ['roms/second/Second.zip', 'roms/second/gamelist.xml']
    );
    assert.deepEqual(
      first.files.filter((file) => file.action).map((file) => file.relativeDestination),
      ['roms/first/gamelist.xml']
    );
    assert.deepEqual(
      second.files.filter((file) => file.action).map((file) => file.relativeDestination),
      ['roms/second/gamelist.xml']
    );
    assert.deepEqual(first.warnings, []);
    assert.deepEqual(second.warnings, []);
    await assert.rejects(readdir(destination));
    await assert.rejects(readdir(otherDestination));
  }));
