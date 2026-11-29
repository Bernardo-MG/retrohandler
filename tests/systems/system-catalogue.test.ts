import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../src/main/systems';

function customSystem(id = 'custom') {
  return {
    id,
    name: 'Custom system',
    manufacturer: null,
    extensions: ['.TEST'],
    plugins: { example: { platform: 'Example catalogue', aliases: ['Example One'] } }
  };
}

function configuration(systems = [customSystem()]) {
  return { systems };
}

test('bundled systems retain mappings and conform to the catalogue schema', () => {
  const catalogue = createDefaultSystemCatalogue();
  const snes = catalogue.get('snes');
  assert.equal(snes?.name, 'Super Nintendo');
  assert.deepEqual(snes?.extensions, ['.sfc', '.smc']);
  for (const system of catalogue.list()) {
    assert.deepEqual(Object.keys(system).sort(), ['extensions', 'id', 'manufacturer', 'name', 'plugins']);
  }
  assert.equal(snes?.plugins.retropie?.folder, 'snes');
  assert.equal(snes?.plugins.libretro?.platform, 'Nintendo - Super Nintendo Entertainment System');
  assert.deepEqual(snes?.plugins.launchbox?.platforms, ['Super Nintendo Entertainment System']);
  assert.equal(catalogue.get('dos')?.plugins.retropie?.folder, 'pc');
  assert.equal(catalogue.get('arcade')?.plugins.libretro, undefined);
  assert.deepEqual(catalogue.get('psx')?.extensions, ['.pbp', '.cue', '.chd', '.iso', '.bin']);
  assert.deepEqual(catalogue.get('psp')?.extensions, ['.cso', '.iso', '.chd']);
  assert.equal(catalogue.get('Needs identification'), undefined);
});

test('bundled catalogue contains only system-defined extensions', () => {
  const snapshot = createDefaultSystemCatalogue().snapshot();
  assert.deepEqual(Object.keys(snapshot), ['systems']);
  const extensions = new Set(snapshot.systems.flatMap((system) => system.extensions));
  assert.deepEqual(
    [...extensions].sort(),
    [
      '.nes',
      '.fds',
      '.sfc',
      '.smc',
      '.gb',
      '.gbc',
      '.gba',
      '.n64',
      '.z64',
      '.v64',
      '.nds',
      '.md',
      '.gen',
      '.smd',
      '.sms',
      '.gg',
      '.a26',
      '.a78',
      '.pce',
      '.pbp',
      '.cso',
      '.ngp',
      '.ngc',
      '.ws',
      '.wsc',
      '.rom',
      '.cue',
      '.gdi',
      '.chd',
      '.iso',
      '.cdi',
      '.bin'
    ].sort()
  );
});

test('custom systems retain stable identities and can share extensions', () => {
  const first = customSystem();
  const second = { ...customSystem('other'), name: 'Another system' };
  const catalogue = new SystemCatalogue(configuration([first, second]));
  assert.equal(catalogue.get('custom')?.name, 'Custom system');
  assert.deepEqual(catalogue.get('custom')?.extensions, ['.test']);
  assert.deepEqual(
    catalogue.list().map((system) => system.id),
    ['custom', 'other']
  );
  assert.equal(catalogue.get('missing'), undefined);
  assert.equal(catalogue.get('constructor'), undefined);
  assert.equal(catalogue.get('custom')?.plugins.toString, undefined);
});

test('catalogue snapshots cannot be changed through the original input or returned configuration', () => {
  const input = configuration();
  const catalogue = new SystemCatalogue(input);
  input.systems[0].name = 'Renamed';
  input.systems[0].extensions.push('.iso');
  input.systems[0].plugins.example.aliases.push('New platform');
  const snapshot = catalogue.snapshot();
  assert.equal(catalogue.get('custom')?.name, 'Custom system');
  assert.deepEqual(catalogue.get('custom')?.extensions, ['.test']);
  assert.deepEqual(catalogue.get('custom')?.plugins.example?.aliases, ['Example One']);
  assert.throws(() => Object.assign(catalogue.get('custom')!, { name: 'Changed' }), TypeError);
  assert.throws(() => Object.assign(snapshot.systems[0].extensions, { 0: '.iso' }), TypeError);
  assert.throws(
    () => Object.assign(snapshot.systems[0].plugins.example!, { platform: 'Changed' }),
    TypeError
  );
});

test('invalid identities and malformed catalogue structures are rejected', () => {
  for (const id of ['', 'Uppercase', '../escape', '__proto__', 'constructor', 'prototype']) {
    assert.throws(
      () => new SystemCatalogue(configuration([customSystem(id)])),
      /Invalid system catalogue: id/
    );
  }
  assert.throws(
    () => new SystemCatalogue(configuration([customSystem(), customSystem()])),
    /duplicate ID custom/
  );
  assert.throws(() => new SystemCatalogue(null), /Invalid system catalogue: root/);
  assert.throws(() => new SystemCatalogue({ ...configuration(), systems: {} }), /systems/);
  assert.throws(() => new SystemCatalogue({ ...configuration(), unknown: true }), /root/);
  assert.throws(() => new SystemCatalogue(configuration([{ ...customSystem(), name: ' ' }])), /name/);
  assert.throws(
    () => new SystemCatalogue({ systems: [{ ...customSystem(), unexpected: true }] }),
    /Invalid system catalogue: system/
  );
});

test('invalid and duplicate extensions are rejected', () => {
  for (const extension of ['nes', '../nes', '.n/es', '.']) {
    const system = customSystem();
    system.extensions = [extension];
    assert.throws(() => new SystemCatalogue(configuration([system])), /extensions/);
  }
  const duplicate = customSystem();
  duplicate.extensions.push('.test');
  assert.throws(() => new SystemCatalogue(configuration([duplicate])), /extensions/);
});

test('integration configuration rejects unsafe keys and invalid data', () => {
  const system = customSystem();
  const input = (plugins: unknown) => ({ ...configuration(), systems: [{ ...system, plugins }] });
  assert.throws(() => new SystemCatalogue(input(JSON.parse('{"__proto__":{}}'))), /plugins/);
  assert.throws(() => new SystemCatalogue(input({ '../example': {} })), /plugin ID/);
  assert.throws(() => new SystemCatalogue(input({ example: JSON.parse('{"constructor":"x"}') })), /plugins/);
  assert.throws(
    () => new SystemCatalogue(input({ example: { platform: true } })),
    /plugins.example.platform/
  );
  assert.throws(
    () => new SystemCatalogue(input({ example: { aliases: ['valid', 123] } })),
    /plugins.example.aliases/
  );
});

test('lookup resolves normalized IDs and unique names without changing strict ID retrieval', () => {
  const catalogue = new SystemCatalogue(configuration());
  const system = catalogue.get('custom');
  assert.ok(system);
  assert.equal(catalogue.lookup(' CUSTOM '), system);
  assert.equal(catalogue.lookup(' Custom__SYSTEM '), system);
  assert.equal(catalogue.lookup('custom-system'), system);
  assert.equal(catalogue.get('CUSTOM'), undefined);
  assert.equal(catalogue.get('Custom system'), undefined);
  assert.equal(catalogue.lookup('unknown'), undefined);
  assert.equal(catalogue.lookup('constructor'), undefined);
});

test('lookup prefers an exact ID and rejects ambiguous normalized names', () => {
  const catalogue = new SystemCatalogue(
    configuration([
      { ...customSystem(), name: 'Shared name' },
      { ...customSystem('other'), name: 'Shared-name' },
      { ...customSystem('third'), name: 'custom' }
    ])
  );
  assert.equal(catalogue.lookup('custom')?.id, 'custom');
  assert.equal(catalogue.lookup('shared_name'), undefined);
  assert.equal(catalogue.lookup('other')?.id, 'other');
});
