import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Registry } from '../../src/main/components/registry';
import { createBuiltinConfigurations } from '../../src/main/desktop/builtin-configurations';
import { createLaunchBoxMappingConfiguration } from '../../src/main/plugins/implementations/launchbox';
import { createLibretroMappingConfiguration } from '../../src/main/plugins/implementations/libretro';
import { createRetroPieMappingConfiguration } from '../../src/main/plugins/implementations/retropie';
import type { PluginConfiguration } from '../../src/main/plugins/configuration/plugin-configuration';
import type { MappingConfigurationSnapshot } from '../../src/contracts/plugins/configuration';

test('built-in plugins own their mapping schemas and share their live configuration stores', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-registration-'));
  try {
    const stores = createBuiltinConfigurations(root);
    const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
    const launchbox = createLaunchBoxMappingConfiguration(
      { id: 'launchbox', name: 'LaunchBox' },
      stores.launchbox
    );
    const libretro = createLibretroMappingConfiguration(
      { id: 'libretro', name: 'Libretro' },
      stores.libretro
    );
    const retropie = createRetroPieMappingConfiguration(
      { id: 'retropie', name: 'RetroPie' },
      stores.retropie
    );
    for (const configuration of [launchbox, libretro, retropie]) {
      configurations.register(configuration);
    }
    assert.deepEqual(configurations.identities(), [
      { id: 'launchbox', name: 'LaunchBox' },
      { id: 'libretro', name: 'Libretro' },
      { id: 'retropie', name: 'RetroPie' }
    ]);
    assert.equal(launchbox.snapshot().kind, 'string-array');
    assert.equal(launchbox.snapshot().label, 'Platform names');
    assert.equal(libretro.snapshot().kind, 'string');
    assert.equal(libretro.snapshot().label, 'Artwork platform');
    assert.equal(retropie.snapshot().kind, 'string');
    assert.equal(retropie.snapshot().label, 'Export folder');
    assert.throws(() => launchbox.save({ nes: 'invalid' }), /Invalid LaunchBox/);
    assert.throws(() => libretro.save({ nes: '../escape' }), /Invalid Libretro/);
    assert.throws(() => retropie.save({ nes: '../escape' }), /Invalid RetroPie/);
    launchbox.save({ nes: ['Custom platform'] });
    libretro.save({ nes: 'Custom Art' });
    retropie.save({ nes: 'custom-folder' });
    assert.deepEqual(stores.launchbox.snapshot().nes, ['Custom platform']);
    assert.equal(stores.libretro.snapshot().nes, 'Custom Art');
    assert.equal(stores.retropie.snapshot().nes, 'custom-folder');
    retropie.reset();
    assert.equal(stores.retropie.snapshot().nes, 'nes');
    assert.equal(stores.libretro.snapshot().nes, 'Custom Art');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
