import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createBuiltinConfigurations } from '../../src/main/desktop/builtin-configurations';
import { validateLaunchBoxMappings } from '../../src/main/plugins/implementations/launchbox';
import { RetroPieLayout } from '../../src/main/plugins/implementations/retropie/retropie-layout';
import { LibretroPlatformResolver } from '../../src/main/plugins/implementations/libretro/libretro-platform-resolver';
import { LaunchBoxTitleMatcher } from '../../src/main/plugins/implementations/launchbox/launchbox-title-matcher';
import { SystemCatalogue } from '../../src/main/systems';

function fixture(run: (root: string) => void): void {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-plugins-'));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const system = { id: 'custom', name: 'Custom', manufacturer: null, extensions: ['.abc'] };
test('plugin configurations persist independently and reset to defaults', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    stores.retropie.save({ nes: 'custom' });
    assert.equal(createBuiltinConfigurations(root).retropie.snapshot().nes, 'custom');
    assert.equal(stores.libretro.snapshot().nes, 'Nintendo - Nintendo Entertainment System');
    assert.throws(() => stores.retropie.save({ nes: '../escape' }), /Invalid RetroPie/);
    assert.equal(stores.retropie.snapshot().nes, 'custom');
    assert.equal(stores.retropie.reset().nes, 'nes');
    stores.launchbox.save({ custom: ['Custom platform'] });
    assert.deepEqual(createBuiltinConfigurations(root).launchbox.snapshot().custom, ['Custom platform']);
    stores.libretro.save({ custom: 'Custom Platform' });
    assert.equal(createBuiltinConfigurations(root).libretro.snapshot().custom, 'Custom Platform');
  }));

test('plugin-specific validation rejects unsafe mapping keys and values', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    assert.throws(() => stores.retropie.save(JSON.parse('{"__proto__":"nes"}')));
    assert.throws(() => stores.retropie.save({ nes: '../escape' }));
    assert.equal(stores.retropie.save({ nes: 'con' }).nes, 'con');
    assert.throws(() => stores.libretro.save({ nes: '../escape' }));
    // @ts-expect-error -- Deliberately bypass the typed API to verify runtime validation.
    assert.throws(() => stores.launchbox.save({ nes: [123] }));
    assert.throws(() => validateLaunchBoxMappings({ nes: [123] }));
    assert.equal('parse' in stores.launchbox, false);
    assert.ok(Object.isFrozen(stores.launchbox.save({ nes: ['NES'] }).nes));
    assert.ok(Object.isFrozen(stores.libretro.save({ nes: 'NES' })));
  }));

test('fresh installations load defaults without creating files or changing the system catalogue', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    assert.equal(stores.retropie.snapshot().nes, 'nes');
    assert.equal(stores.libretro.snapshot().nes, 'Nintendo - Nintendo Entertainment System');
    assert.deepEqual(stores.launchbox.snapshot().nes, ['Nintendo Entertainment System']);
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
    writeFileSync(store.filePath, '{invalid');
    const invalid = createBuiltinConfigurations(root).retropie;
    assert.ok(invalid.warning);
    assert.equal(invalid.snapshot().nes, 'nes');
    assert.throws(() => invalid.reset());
    assert.equal(readFileSync(store.filePath, 'utf8'), '{invalid');
  }));

test('persisted mappings are used by integrations and unresolved system IDs remain inactive', () =>
  fixture((root) => {
    const stores = createBuiltinConfigurations(root);
    stores.retropie.save({ custom: 'custom-folder', missing: 'missing-folder' });
    stores.libretro.save({ custom: 'Custom Art', missing: 'Missing Art' });
    stores.launchbox.save({ custom: ['Custom Metadata'] });
    const loaded = createBuiltinConfigurations(root);
    const catalogue = new SystemCatalogue({ systems: [system] });
    const layout = new RetroPieLayout({}, catalogue, loaded.retropie.snapshot());
    assert.deepEqual(layout.resolveRomDestination({ system: 'Custom', relativePath: 'Game.abc' }), {
      system: 'custom-folder',
      filename: 'Game.abc',
      relativeDestination: 'roms/custom-folder/Game.abc'
    });
    assert.deepEqual(layout.resolveRomDestination({ system: 'missing', relativePath: 'Game.abc' }), {
      warning: 'Unmapped system: missing'
    });
    const mappings = loaded.libretro.snapshot();
    assert.equal(LibretroPlatformResolver.resolve('Custom', catalogue, mappings), 'Custom Art');
    assert.equal(LibretroPlatformResolver.resolve('Missing Art', catalogue, mappings), null);
    const matcher = new LaunchBoxTitleMatcher(
      { title: 'Game', platform: 'Custom' },
      catalogue,
      loaded.launchbox.snapshot()
    );
    assert.equal(
      matcher.rank([
        { id: 1, title: 'Game', platform: 'Other', released: '' },
        { id: 2, title: 'Game', platform: 'Custom Metadata', released: '' }
      ])[0].id,
      2
    );
  }));
