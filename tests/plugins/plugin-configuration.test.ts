import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { MappingConfiguration } from '../../src/main/plugins/configuration/mapping-configuration';
import { createBuiltinConfigurations } from '../../src/main/desktop/builtin-configurations';
import { RetroPiePlatformResolver } from '../../src/main/plugins/implementations/retropie/retropie-platform-resolver';
import { LibretroPlatformResolver } from '../../src/main/plugins/implementations/libretro/libretro-platform-resolver';
import { LaunchBoxTitleMatcher } from '../../src/main/plugins/implementations/launchbox/launchbox-title-matcher';
import { SystemCatalogue } from '../../src/main/systems';
import { mappingValues } from '../../src/renderer/features/plugins/plugin-management-model';

function fixture(run: (root: string) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-plugins-'));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('built-in configuration components use a shared component with typed defaults', () =>
  fixture((root) => {
    const configurations = createBuiltinConfigurations(root);
    assert.ok(configurations.retropie instanceof MappingConfiguration);
    assert.ok(configurations.launchbox instanceof MappingConfiguration);
    assert.ok(configurations.libretro instanceof MappingConfiguration);
    const folder: string = configurations.retropie.snapshot().mappings.nes;
    const platforms: readonly string[] = configurations.launchbox.snapshot().mappings.nes;
    const artwork: string = configurations.libretro.snapshot().mappings.nes;
    assert.equal(folder, 'nes');
    assert.deepEqual(platforms, ['Nintendo Entertainment System']);
    assert.equal(artwork, 'Nintendo - Nintendo Entertainment System');
  }));

const system = { id: 'custom', name: 'Custom', manufacturer: null, extensions: ['.abc'] };
test('plugin configurations persist independently and reset to defaults', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    stores.retropie.save({ nes: 'custom' });
    assert.equal(createBuiltinConfigurations(root).retropie.snapshot().mappings.nes, 'custom');
    assert.equal(stores.libretro.snapshot().mappings.nes, 'Nintendo - Nintendo Entertainment System');
    assert.throws(() => stores.retropie.save({ nes: '../escape' }), /Invalid RetroPie/);
    assert.equal(stores.retropie.snapshot().mappings.nes, 'custom');
    assert.equal(stores.retropie.reset().mappings.nes, 'nes');
    stores.launchbox.save({ custom: ['Custom platform'] });
    assert.deepEqual(createBuiltinConfigurations(root).launchbox.snapshot().mappings.custom, [
      'Custom platform'
    ]);
    stores.libretro.save({ custom: 'Custom Platform' });
    assert.equal(createBuiltinConfigurations(root).libretro.snapshot().mappings.custom, 'Custom Platform');
  }));

test('plugin-specific validation rejects unsafe mapping keys and values', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    assert.throws(() => stores.retropie.save(JSON.parse('{"__proto__":"nes"}')));
    assert.throws(() => stores.retropie.save({ nes: '../escape' }));
    assert.equal(stores.retropie.save({ nes: 'con' }).mappings.nes, 'con');
    assert.throws(() => stores.libretro.save({ nes: '../escape' }));
    assert.throws(() => stores.launchbox.save({ nes: [123] }));
    assert.equal('parse' in stores.launchbox, false);
    assert.ok(Object.isFrozen(stores.launchbox.save({ nes: ['NES'] }).mappings.nes));
    assert.ok(Object.isFrozen(stores.libretro.save({ nes: 'NES' }).mappings));
  }));

test('catalogue and mapping editors enforce the same system identifiers', () =>
  fixture((root) => {
    const store = createBuiltinConfigurations(root).retropie;
    for (const id of ['', '__proto__', 'constructor', 'prototype', 'Uppercase', 'a'.repeat(65)]) {
      assert.throws(() => new SystemCatalogue({ systems: [{ ...system, id }] }));
      assert.throws(() => store.save({ [id]: 'nes' }));
      assert.throws(() => mappingValues([{ key: 0, systemId: id, value: 'nes' }], 'string'));
    }
    const id = 'custom-2';
    assert.ok(new SystemCatalogue({ systems: [{ ...system, id }] }).lookup(id));
    assert.equal(store.save({ [id]: 'nes' }).mappings[id], 'nes');
    assert.equal(mappingValues([{ key: 0, systemId: id, value: 'nes' }], 'string')[id], 'nes');
  }));

test('fresh installations load defaults without creating files or changing the system catalogue', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    assert.equal(stores.retropie.snapshot().mappings.nes, 'nes');
    assert.equal(stores.libretro.snapshot().mappings.nes, 'Nintendo - Nintendo Entertainment System');
    assert.deepEqual(stores.launchbox.snapshot().mappings.nes, ['Nintendo Entertainment System']);
    assert.equal(existsSync(path.join(root, 'plugins')), false);
    const file = path.join(root, 'systems.json');
    const clean = JSON.stringify({ systems: [system] });
    writeFileSync(file, clean);
    createBuiltinConfigurations(root);
    stores.retropie.save({ custom: 'custom-folder' });
    assert.equal(readFileSync(file, 'utf8'), clean);
  }));

test('malformed plugin files are preserved and read-only', () =>
  fixture((root) => {
    const store = createBuiltinConfigurations(root).retropie;
    store.reset();
    const file = path.join(root, 'plugins', 'retropie.json');
    writeFileSync(file, '{invalid');
    const invalid = createBuiltinConfigurations(root).retropie;
    assert.ok(invalid.snapshot().warning);
    assert.equal(invalid.snapshot().mappings.nes, 'nes');
    assert.throws(() => invalid.reset());
    assert.equal(readFileSync(file, 'utf8'), '{invalid');
  }));

test('persisted mappings are used by integrations and unresolved system IDs remain inactive', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    stores.retropie.save({ custom: 'custom-folder', missing: 'missing-folder' });
    stores.libretro.save({ custom: 'Custom Art', missing: 'Missing Art' });
    stores.launchbox.save({ custom: ['Custom Metadata'] });
    const loaded = createBuiltinConfigurations(root);
    const catalogue = new SystemCatalogue({ systems: [system] });
    const platforms = new RetroPiePlatformResolver({}, catalogue, loaded.retropie.snapshot().mappings);
    assert.equal(platforms.resolveSystem('Custom'), 'custom-folder');
    assert.equal(platforms.resolveSystem('missing'), undefined);
    const mappings = loaded.libretro.snapshot().mappings;
    assert.equal(LibretroPlatformResolver.resolve('Custom', catalogue, mappings), 'Custom Art');
    assert.equal(LibretroPlatformResolver.resolve('Missing Art', catalogue, mappings), null);
    const matcher = new LaunchBoxTitleMatcher(
      { title: 'Game', platform: 'Custom' },
      catalogue,
      loaded.launchbox.snapshot().mappings
    );
    assert.equal(
      matcher.rank([
        { id: 1, title: 'Game', platform: 'Other', released: '' },
        { id: 2, title: 'Game', platform: 'Custom Metadata', released: '' }
      ])[0].id,
      2
    );
  }));
