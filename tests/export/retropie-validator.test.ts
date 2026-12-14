import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import { RetroPieValidator } from '../../src/main/plugins/implementations/retropie/retropie-validator';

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

test('RetroPie resolves default mappings and own overrides', () => {
  const validator = new RetroPieValidator();
  const game = entry('nes');
  assert.ok(validator.validate([game], {}).references.has('roms/nes/nes.zip'));
  assert.ok(validator.validate([game], { nes: 'custom' }).references.has('roms/custom/nes.zip'));
  for (const system of ['unknown', 'constructor']) {
    assert.throws(
      () => validator.validate([entry(system)], Object.create({ [system]: 'nes' })),
      /No exportable ROMs.*Unmapped system/
    );
  }
});

test('RetroPie validation snapshots mappings and overrides per export and refreshes them for the next export', () => {
  const mappings = { nes: 'nes' };
  const overrides = { unknown: 'custom' };
  const validator = new RetroPieValidator(undefined, () => mappings);
  const entries = [entry('nes'), entry('unknown')];
  const first = validator.validate(entries, overrides);
  mappings.nes = 'changed';
  overrides.unknown = 'other';
  assert.deepEqual(
    [...first.references.values()].map(({ folder }) => folder),
    ['nes', 'custom']
  );
  assert.deepEqual(
    [...validator.validate(entries, overrides).references.values()].map(({ folder }) => folder),
    ['changed', 'other']
  );
});

test('RetroPie reserves gamelist destinations across systems sharing the same export folder', () => {
  const validator = new RetroPieValidator();
  const games = [entry('nes'), { ...entry('snes'), filename: 'GAMELIST.XML' }];
  assert.throws(
    () => validator.validate(games, { nes: 'shared', snes: 'shared' }),
    /Duplicate export destination: roms\/shared\/gamelist\.xml/
  );
});

test('RetroPie retains portable filename collisions when several systems share a folder', () => {
  const validator = new RetroPieValidator();
  const games = [
    { ...entry('nes'), filename: 'Game.zip' },
    { ...entry('snes'), filename: 'GAME.ZIP' }
  ];
  const result = validator.validate(games, { nes: 'shared', snes: 'shared' });
  assert.equal(result.validation.exportableRoms, 1);
  assert.equal(result.validation.skippedRoms, 1);
  assert.equal(result.validation.collisions[0].path, 'roms/shared/game.zip');
  assert.equal(result.references.get('roms/shared/game.zip')?.folder, 'shared');
  assert.deepEqual(result.references.get('roms/shared/game.zip')?.entries, games);
});
