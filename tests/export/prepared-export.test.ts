import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { test } from 'node:test';
import type { ExportOptions } from '../../src/contracts/plugins/export';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import type { FileOperation } from '../../src/main/components/file-operations/file-operation';
import { PreparedExport, type ExportEntry } from '../../src/main/plugins/export/prepared-export';
import { summarizePlan } from '../../src/renderer/features/export/export-model';

const MIB = 1024 * 1024;
const destination = new FileDestination(path.resolve('destination'));
const options: ExportOptions = {
  destination: destination.root,
  source: null,
  includeArtwork: true,
  overrides: {}
};
const rom = {
  kind: 'rom' as const,
  source: path.resolve('source', 'Game.zip'),
  relativeDestination: 'roms/nes/Game.zip',
  size: 64 * MIB
};

function operation(
  relativeDestination: string,
  action: FileOperation['action'],
  size: number
): FileOperation {
  const bytes = Buffer.alloc(size, 1);
  const outputHash = createHash('sha256').update(bytes).digest('hex');
  const previousHash =
    action === 'create'
      ? null
      : action === 'reuse'
        ? outputHash
        : createHash('sha256').update('old').digest('hex');
  return {
    relativeDestination,
    content: { bytes },
    maxBytes: size + 1,
    size,
    action,
    previousHash,
    outputHash
  };
}

function prepare(
  entries: readonly ExportEntry[],
  systems: readonly string[] = ['nes'],
  warnings: readonly string[] = [],
  totalRoms = 1
): PreparedExport {
  return PreparedExport.fromEntries(
    'test-exporter',
    options,
    destination,
    entries,
    systems,
    warnings,
    totalRoms
  );
}

test('export statistics count created and updated output, not references, reuses or conflicts', () => {
  const created = operation('roms/nes/images/new.png', 'create', MIB);
  const updated = operation('roms/nes/gamelist.xml', 'update', MIB / 2);
  const reused = operation('roms/nes/images/reused.png', 'reuse', 2 * MIB);
  const entries: ExportEntry[] = [
    rom,
    { kind: 'artwork', operation: created },
    { kind: 'gamelist', operation: updated },
    { kind: 'artwork', operation: reused },
    {
      kind: 'artwork',
      source: path.resolve('cache', 'blocked.png'),
      relativeDestination: 'roms/nes/images/blocked.png',
      size: 8 * MIB,
      conflict: 'Existing destination conflict'
    }
  ];
  const prepared = prepare(entries);
  assert.equal(prepared.plan.skippedRoms, 0);
  assert.equal(prepared.plan.bytes, 1.5 * MIB);
  assert.deepEqual(prepared.operations, [created, updated, reused]);
  const summary = summarizePlan(prepared.plan);
  assert.equal(summary.references, 1);
  assert.equal(summary.created, 1);
  assert.equal(summary.updated, 1);
  assert.equal(summary.reused, 1);
  assert.equal(summary.mibToWrite, '1.50');
  assert.deepEqual(
    summary.writtenFiles.map((file) => file.relativeDestination),
    [created.relativeDestination, updated.relativeDestination]
  );
  assert.equal(summary.canGenerate, false);
  const unblocked = prepare(entries.slice(0, -1));
  assert.equal(unblocked.plan.bytes, prepared.plan.bytes);
  assert.equal(summarizePlan(unblocked.plan).canGenerate, true);
});

test('approval covers the complete preview and ordered operation versions', () => {
  const artwork = operation('roms/nes/images/cover.png', 'create', 4);
  const gamelist = operation('roms/nes/gamelist.xml', 'update', 8);
  const entries: ExportEntry[] = [
    rom,
    { kind: 'artwork', operation: artwork },
    { kind: 'gamelist', operation: gamelist }
  ];
  const approved = prepare(entries).plan.fingerprint;
  assert.equal(prepare(entries).plan.fingerprint, approved);
  assert.doesNotThrow(() => prepare(entries).assertApprovedForExecution(approved));

  const variants: [string, PreparedExport][] = [
    ['systems', prepare(entries, ['nes', 'snes'])],
    ['skipped ROMs', prepare(entries, ['nes'], [], 2)],
    ['warnings', prepare(entries, ['nes'], ['Skipped artwork'])],
    ['operation order', prepare([rom, entries[2], entries[1]])],
    [
      'read limit',
      prepare([
        rom,
        { kind: 'artwork', operation: { ...artwork, maxBytes: artwork.maxBytes + 1 } },
        entries[2]
      ])
    ]
  ];
  assert.equal(variants[1][1].plan.skippedRoms, 1);
  for (const [label, prepared] of variants) {
    assert.notEqual(prepared.plan.fingerprint, approved, label);
    assert.throws(() => prepared.assertApprovedForExecution(approved), /Export preview changed/, label);
  }
});
