import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  createBuiltinConfigurations,
  migrateLegacyMappings
} from '../../src/main/plugins/builtin-configurations';
import { validateRetroPieMappings } from '../../src/main/export/retropie/retropie-configuration';
import { validateLibretroMappings } from '../../src/main/metadata/libretro/libretro-configuration';
import { validateLaunchBoxMappings } from '../../src/main/metadata/launchbox/launchbox-configuration';
import { RetroPieLayout } from '../../src/main/export/retropie/retropie-layout';
import { libretroPlatform } from '../../src/main/metadata/libretro/libretro-platforms';
import { LaunchBoxTitleMatcher } from '../../src/main/metadata/launchbox/launchbox-title-matcher';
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
const legacy = JSON.stringify({
  systems: [
    {
      ...system,
      plugins: {
        retropie: { folder: 'custom' },
        libretro: { platform: 'Custom Platform' },
        launchbox: { platforms: ['Custom'] }
      }
    }
  ]
});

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

test('plugin-specific validation rejects unsafe mapping keys and values', () => {
  assert.throws(() => validateRetroPieMappings(JSON.parse('{"__proto__":"nes"}')));
  assert.throws(() => validateRetroPieMappings({ nes: 'con' }));
  assert.throws(() => validateLibretroMappings({ nes: '../escape' }));
  assert.throws(() => validateLaunchBoxMappings({ nes: [123] }));
  assert.ok(Object.isFrozen(validateLaunchBoxMappings({ nes: ['NES'] }).nes));
  assert.ok(Object.isFrozen(validateLibretroMappings({ nes: 'NES' })));
});

test('fresh and already-decoupled installations do not create migration files', () =>
  fixture((root) => {
    migrateLegacyMappings(root);
    assert.equal(existsSync(path.join(root, 'plugins')), false);
    const file = path.join(root, 'systems.json');
    const clean = JSON.stringify({ systems: [system] });
    writeFileSync(file, clean);
    migrateLegacyMappings(root);
    assert.equal(readFileSync(file, 'utf8'), clean);
    assert.equal(existsSync(`${file}.pre-plugins.bak`), false);
    assert.equal(existsSync(path.join(root, 'plugins')), false);
  }));

test('migration preserves custom systems and mappings and keeps the original backup', () =>
  fixture((root) => {
    const file = path.join(root, 'systems.json');
    writeFileSync(file, legacy);
    migrateLegacyMappings(root);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { systems: [system] });
    assert.equal(readFileSync(`${file}.pre-plugins.bak`, 'utf8'), legacy);
    const stores = createBuiltinConfigurations(root);
    assert.equal(stores.retropie.snapshot().custom, 'custom');
    assert.equal(stores.libretro.snapshot().custom, 'Custom Platform');
    assert.deepEqual(stores.launchbox.snapshot().custom, ['Custom']);
    assert.equal(stores.retropie.snapshot().nes, undefined);
    migrateLegacyMappings(root);
    assert.equal(readFileSync(`${file}.pre-plugins.bak`, 'utf8'), legacy);
  }));

test('an interrupted migration resumes when the backup and existing mappings match', () =>
  fixture((root) => {
    const file = path.join(root, 'systems.json');
    writeFileSync(file, legacy);
    writeFileSync(`${file}.pre-plugins.bak`, legacy);
    const stores = createBuiltinConfigurations(root);
    stores.launchbox.save({ custom: ['Custom'] });
    migrateLegacyMappings(root);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { systems: [system] });
    assert.equal(createBuiltinConfigurations(root).retropie.snapshot().custom, 'custom');
  }));

test('conflicting migration never overwrites the existing catalogue or plugin settings', () =>
  fixture((root) => {
    const file = path.join(root, 'systems.json');
    writeFileSync(file, legacy);
    createBuiltinConfigurations(root).retropie.save({ custom: 'new' });
    assert.throws(() => migrateLegacyMappings(root), /conflicts with migration/);
    assert.equal(readFileSync(file, 'utf8'), legacy);
    assert.equal(createBuiltinConfigurations(root).retropie.snapshot().custom, 'new');
    assert.equal(existsSync(`${file}.pre-plugins.bak`), false);
    assert.equal(existsSync(path.join(root, 'plugins', 'launchbox.json')), false);
  }));

test('unknown legacy integration settings are not silently discarded', () =>
  fixture((root) => {
    const file = path.join(root, 'systems.json');
    const unknown = JSON.stringify({ systems: [{ ...system, plugins: { example: { key: 'value' } } }] });
    writeFileSync(file, unknown);
    assert.throws(() => migrateLegacyMappings(root), /Unsupported legacy mapping/);
    assert.equal(readFileSync(file, 'utf8'), unknown);
    assert.equal(existsSync(path.join(root, 'plugins')), false);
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
    assert.equal(libretroPlatform('Custom', catalogue, loaded.libretro.snapshot()), 'Custom Art');
    assert.equal(libretroPlatform('Missing Art', catalogue, loaded.libretro.snapshot()), null);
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
