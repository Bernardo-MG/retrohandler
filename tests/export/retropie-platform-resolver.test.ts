import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';

test('RetroPie resolves default mappings and own overrides', () => {
  const system = 'Nintendo Entertainment System';
  assert.equal(new RetroPiePlatformResolver({}).resolveSystem(system), 'nes');
  assert.equal(new RetroPiePlatformResolver({ [system]: 'custom' }).resolveSystem(system), 'custom');
  assert.equal(
    new RetroPiePlatformResolver(Object.create({ Unknown: 'nes' })).resolveSystem('Unknown'),
    undefined
  );
  assert.equal(new RetroPiePlatformResolver({}).resolveSystem('constructor'), undefined);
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
