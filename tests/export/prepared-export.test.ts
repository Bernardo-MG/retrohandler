import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { test } from 'node:test';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import type { FileOperation } from '../../src/main/components/file-operations/file-operation';
import { PreparedExport, type ExportEntry } from '../../src/main/plugins/export/prepared-export';

const MIB = 1024 * 1024;
const destination = new FileDestination(path.resolve('destination'));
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
  assert.deepEqual(prepared.plan.conflicts, ['roms/nes/images/blocked.png: Existing destination conflict']);
  const unblocked = prepare(entries.slice(0, -1));
  assert.equal(unblocked.plan.bytes, prepared.plan.bytes);
  assert.deepEqual(unblocked.plan.conflicts, []);
});
