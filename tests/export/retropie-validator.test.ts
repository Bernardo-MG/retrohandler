import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import { RetroPieValidator } from '../../src/main/plugins/implementations/retropie/retropie-validator';

test('RetroPie resolves default mappings and own overrides', () => {
  const system = 'nes';
  assert.equal(RetroPieValidator.resolveSystem(system, {}), 'nes');
  assert.equal(RetroPieValidator.resolveSystem(system, { [system]: 'custom' }), 'custom');
  assert.equal(RetroPieValidator.resolveSystem('unknown', Object.create({ unknown: 'nes' })), undefined);
  assert.equal(RetroPieValidator.resolveSystem('constructor', {}), undefined);
});

test('RetroPie validation snapshots mappings and overrides per export and refreshes them for the next export', () => {
  const mappings = { nes: 'nes' };
  const overrides = { unknown: 'custom' };
  const validator = new RetroPieValidator(undefined, () => mappings);
  const entry = (systemId: string): LibraryEntry => ({
    id: systemId,
    source: '/source',
    folder: '/source',
    filename: `${systemId}.zip`,
    name: systemId,
    systemId,
    sourceSystemId: systemId,
    bytes: 1
  });
  const entries = [entry('nes'), entry('unknown')];
  const first = validator.validate(entries, overrides);
  mappings.nes = 'changed';
  overrides.unknown = 'other';
  assert.deepEqual(
    [...first.references.values()].map(({ systemId }) => systemId),
    ['nes', 'custom']
  );
  assert.deepEqual(
    [...validator.validate(entries, overrides).references.values()].map(({ systemId }) => systemId),
    ['changed', 'other']
  );
});
