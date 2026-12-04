import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, realpath, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { ExportInputPreparer, type ExportLibrary } from '../../src/main/plugins/export';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import { FileOperationPlanner } from '../../src/main/components/file-operations/file-operation-planner';
import { PreparedExport, type ExportEntry } from '../../src/main/plugins/export/prepared-export';
import { RetroPieExportBuilder } from '../../src/main/plugins/implementations/retropie/retropie-export-builder';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';
import { resolveRetroPieRom } from '../../src/main/plugins/implementations/retropie/retropie-rom';
import { retroPiePaths } from '../../src/main/plugins/implementations/retropie/retropie-paths';
import { RetroPieGameList } from '../../src/main/plugins/implementations/retropie/retropie-gamelist';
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
  assert.deepEqual(resolveRetroPieRom(entry, new RetroPiePlatformResolver({})), {
    system: 'nes',
    filename: 'Game.zip',
    relativeDestination: 'roms/nes/Game.zip'
  });
  assert.deepEqual(
    resolveRetroPieRom(entry, new RetroPiePlatformResolver({ 'Nintendo Entertainment System': 'custom' })),
    {
      system: 'custom',
      filename: 'Game.zip',
      relativeDestination: 'roms/custom/Game.zip'
    }
  );
  assert.deepEqual(
    resolveRetroPieRom(
      { ...entry, system: 'Unknown' },
      new RetroPiePlatformResolver(Object.create({ Unknown: 'nes' }))
    ),
    { warning: 'Unmapped system: Unknown' }
  );
  assert.deepEqual(
    resolveRetroPieRom({ ...entry, system: 'constructor' }, new RetroPiePlatformResolver({})),
    { warning: 'Unmapped system: constructor' }
  );
  assert.deepEqual(
    resolveRetroPieRom(entry, new RetroPiePlatformResolver({ 'Nintendo Entertainment System': 'con' })),
    { system: 'con', filename: 'Game.zip', relativeDestination: 'roms/con/Game.zip' }
  );
  for (const invalid of ['', '../escape', 'NES', 'a'.repeat(51)]) {
    assert.deepEqual(
      resolveRetroPieRom(entry, new RetroPiePlatformResolver({ 'Nintendo Entertainment System': invalid })),
      { warning: 'Unmapped system: Nintendo Entertainment System' }
    );
  }
});

test('RetroPie ROM layout flattens filenames and reports unsupported formats and names', () => {
  const platforms = new RetroPiePlatformResolver({});
  const entry = { system: 'Nintendo Entertainment System', relativePath: 'subdir/Game.zip' };
  const expected = { system: 'nes', filename: 'Game.zip', relativeDestination: 'roms/nes/Game.zip' };
  assert.deepEqual(resolveRetroPieRom(entry, platforms), expected);
  assert.deepEqual(resolveRetroPieRom({ ...entry, relativePath: 'subdir\\Game.zip' }, platforms), expected);
  assert.match(
    (resolveRetroPieRom({ ...entry, system: 'Unknown' }, platforms) as { warning: string }).warning,
    /Unmapped system/
  );
  assert.match(
    (resolveRetroPieRom({ ...entry, relativePath: 'Game.7Z' }, platforms) as { warning: string }).warning,
    /compatibility/
  );
  assert.match(
    (resolveRetroPieRom({ ...entry, relativePath: 'Game\u0001.zip' }, platforms) as { warning: string })
      .warning,
    /Unsupported filename/
  );
  assert.deepEqual(resolveRetroPieRom({ ...entry, relativePath: 'Game?.zip' }, platforms), {
    system: 'nes',
    filename: 'Game?.zip',
    relativeDestination: 'roms/nes/Game?.zip'
  });
});

test('a prepared filesystem export supports independent output and binds approval to its identity', async () =>
  fixture(async (_, source, destination) => {
    const entries = [game(source, 'Game.zip')];
    const options = optionsFor(destination);
    const input = await new ExportInputPreparer(libraryFor(entries)).prepare(options);
    assert.deepEqual(input.entries, entries);
    assert.equal(input.destination.root, destination);
    const operation = await new FileOperationPlanner(input.destination).planGeneratedFile({
      relativeDestination: 'index.json',
      maxBytes: 100,
      generate: () => Buffer.from('{}')
    });
    const exportEntries: ExportEntry[] = [
      { source: path.join(source, 'Game.zip'), relativeDestination: 'Game.zip', size: 4, kind: 'rom' },
      { kind: 'gamelist', operation }
    ];
    const prepared = PreparedExport.fromEntries(
      'test-exporter',
      options,
      input.destination,
      exportEntries,
      [],
      [],
      1
    );
    const alternate = PreparedExport.fromEntries(
      'alternate',
      options,
      input.destination,
      exportEntries,
      [],
      [],
      1
    );
    const plan = prepared.plan;
    assert.notEqual(alternate.plan.fingerprint, plan.fingerprint);
    await assert.rejects(alternate.execute(plan.fingerprint), /preview changed/);
    assert.equal(plan.destination, destination);
    // Check the complete approval payload independently of PreparedExport.
    const { fingerprint, ...approvedPlan } = plan;
    const versions = prepared.operations.map(
      ({ relativeDestination, previousHash, outputHash, maxBytes }) => ({
        relativeDestination,
        previousHash,
        outputHash,
        maxBytes
      })
    );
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

test('overlapping destinations are rejected before creating the platform resolver', async () =>
  fixture(async (root, source) => {
    let called = false;
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(libraryFor([])),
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

test('RetroPie builder prepares references separately from executable operations', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const entries = [game(source, 'Game.zip')];
    const prepared = await RetroPieExportBuilder.build(
      createTestImageCache(path.join(root, 'cache')),
      'retropie',
      optionsFor(destination),
      new FileDestination(destination),
      new RetroPiePlatformResolver({}),
      entries
    );
    assert.deepEqual(
      prepared.plan.files.map((file) => file.kind),
      ['rom', 'gamelist']
    );
    assert.deepEqual(
      prepared.operations.map((operation) => operation.relativeDestination),
      ['roms/nes/gamelist.xml']
    );
    assert.equal(prepared.plan.skippedRoms, 0);
    await assert.rejects(readdir(destination));
  }));

test('one exporter can prepare and execute independent destinations without a component lock', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const exporter = new RetroPieExporter(
      new ExportInputPreparer(libraryFor([game(source, 'Game.zip')])),
      createTestImageCache(path.join(root, 'cache'))
    );
    const options = optionsFor(destination);
    const otherOptions = optionsFor(path.join(root, 'other-destination'));
    const [plan, otherPlan] = await Promise.all([exporter.preview(options), exporter.preview(otherOptions)]);
    // Application-level scheduling belongs to the caller. The destinations do not overlap.
    assert.deepEqual(
      await Promise.all([
        exporter.execute(options, plan.fingerprint),
        exporter.execute(otherOptions, otherPlan.fingerprint)
      ]),
      [{ copied: 1 }, { copied: 1 }]
    );
    const repeat = await exporter.preview(options);
    assert.deepEqual(await exporter.execute(options, repeat.fingerprint), { copied: 0 });
  }));

test('the exporter can retry after a preparation failure', async () =>
  fixture(async (root, source, destination) => {
    await writeFile(path.join(source, 'Game.zip'), 'data');
    const library = libraryFor([game(source, 'Game.zip')]);
    let fail = false;
    const exporter = new RetroPieExporter(
      new ExportInputPreparer({
        async queryLibrary(query) {
          if (fail) throw new Error('Preparation failed');
          return library.queryLibrary(query);
        }
      }),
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
    const entries: ExportEntry[] = [rom, { kind: 'gamelist', operation }];
    const prepare = (items: readonly ExportEntry[]) =>
      PreparedExport.fromEntries('test-exporter', options, scope, items, [], [], 1);
    const prepared = prepare(entries);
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
    const blocked = prepare([rom, conflict]);
    assert.deepEqual(blocked.operations, []);
    assert.deepEqual(blocked.plan.conflicts, ['blocked.xml: Existing destination conflict']);
    assert.throws(
      () => blocked.assertApprovedForExecution(blocked.plan.fingerprint),
      /Resolve destination conflicts/
    );
    assert.throws(
      () => prepare([...entries, { ...rom, relativeDestination: 'game.zip' }]),
      /Duplicate export destination/
    );
    assert.throws(
      () => prepare([...entries, { kind: 'gamelist', operation }]),
      /Duplicate export destination/
    );
    // Malformed entries must not bypass runtime checks.
    const invalidRom = { ...rom, operation } as unknown as ExportEntry;
    assert.throws(() => prepare([invalidRom]), /ROM reference cannot be an export operation/);
    const missingWrite = { ...rom, kind: 'gamelist' } as unknown as ExportEntry;
    assert.throws(() => prepare([missingWrite, conflict]), /Export operation missing/);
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
    const input = await new ExportInputPreparer(library).prepare(optionsFor(destination));
    assert.deepEqual(input.entries, entries);
    assert.deepEqual(offsets, [0, 2, 4]);
  }));

test('library pagination rejects oversized or stalled results', async () =>
  fixture(async (_, source, destination) => {
    const item = game(source, 'Game.zip');
    const oversized: ExportLibrary = { queryLibrary: async () => ({ items: [item], total: 250001 }) };
    const stalled: ExportLibrary = { queryLibrary: async () => ({ items: [], total: 1 }) };
    await assert.rejects(
      new ExportInputPreparer(oversized).prepare(optionsFor(destination)),
      /Library changed during export preview/
    );
    await assert.rejects(
      new ExportInputPreparer(stalled).prepare(optionsFor(destination)),
      /Library changed during export preview/
    );
  }));

test('RetroPie layout consistently resolves references and target paths for the same system', () => {
  const platforms = new RetroPiePlatformResolver({ Custom: 'custom' });
  assert.deepEqual(resolveRetroPieRom({ system: 'Custom', relativePath: 'nested/Game.zip' }, platforms), {
    system: 'custom',
    filename: 'Game.zip',
    relativeDestination: 'roms/custom/Game.zip'
  });
  assert.equal(
    path.posix.join(retroPiePaths.system('custom'), retroPiePaths.artwork('cover.png')),
    'roms/custom/images/cover.png'
  );
  assert.equal(
    path.posix.join(retroPiePaths.system('custom'), retroPiePaths.gamelist),
    'roms/custom/gamelist.xml'
  );
  assert.equal(
    RetroPieGameList.normalizeGameReference('~/RetroPie/roms/custom/Game.zip', 'custom'),
    'Game.zip'
  );
  assert.equal(
    RetroPieGameList.normalizeGameReference('/home/pi/RetroPie/roms/nes/Game.zip', 'custom'),
    null
  );
  assert.equal(RetroPieGameList.normalizeGameReference('../Game.zip', 'custom'), null);
  assert.equal(RetroPieGameList.normalizeGameReference('./nested/Game.zip', 'custom'), 'nested/Game.zip');
  assert.equal(
    RetroPieGameList.normalizeGameReference('/home/pi/RetroPie/roms/custom/Game.zip', 'custom'),
    'Game.zip'
  );
  assert.equal(RetroPieGameList.normalizeGameReference('C:/Game.zip', 'custom'), null);
  assert.equal(RetroPieGameList.normalizeGameReference('nested\\Game.zip', 'custom'), null);
});

test('concurrent previews from one RetroPie exporter keep their layout and files independent', async () =>
  fixture(async (root, source, destination) => {
    const otherSource = path.join(root, 'other-source');
    await mkdir(otherSource);
    await writeFile(path.join(source, 'First.zip'), 'data');
    await writeFile(path.join(otherSource, 'Second.zip'), 'data');
    const entries = [game(source, 'First.zip'), game(otherSource, 'Second.zip')];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer({
        async queryLibrary(query) {
          const selected = entries.filter((entry) => !query.source || entry.source === query.source);
          return { items: selected.slice(query.offset, query.offset + query.limit), total: selected.length };
        }
      }),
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
