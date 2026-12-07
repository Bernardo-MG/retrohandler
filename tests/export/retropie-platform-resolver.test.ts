import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';

test('RetroPie system mapping respects own overrides and rejects invalid destinations', () => {
  const system = 'Nintendo Entertainment System';
  assert.equal(new RetroPiePlatformResolver({}).resolveSystem(system), 'nes');
  assert.equal(new RetroPiePlatformResolver({ [system]: 'custom' }).resolveSystem(system), 'custom');
  assert.equal(
    new RetroPiePlatformResolver(Object.create({ Unknown: 'nes' })).resolveSystem('Unknown'),
    undefined
  );
  assert.equal(new RetroPiePlatformResolver({}).resolveSystem('constructor'), undefined);
  assert.equal(new RetroPiePlatformResolver({ [system]: 'con' }).resolveSystem(system), 'con');
  for (const invalid of ['', '../escape', 'NES', 'a'.repeat(51)]) {
    assert.equal(new RetroPiePlatformResolver({ [system]: invalid }).resolveSystem(system), undefined);
  }
});

test('RetroPie mappings and overrides remain snapshots for one export', () => {
  const mappings = { nes: 'nes' };
  const overrides = { Unknown: 'custom' };
  const resolver = new RetroPiePlatformResolver(overrides, undefined, mappings);
  mappings.nes = 'changed';
  overrides.Unknown = 'changed';
  assert.equal(resolver.resolveSystem('nes'), 'nes');
  assert.equal(resolver.resolveSystem('Unknown'), 'custom');
});
