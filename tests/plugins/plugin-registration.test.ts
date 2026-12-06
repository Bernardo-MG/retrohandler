import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ExportInputPreparer } from '../../src/main/plugins/export';
import { Registry } from '../../src/main/components/registry';
import { HttpClient } from '../../src/main/components/http/http-client';
import { ZipArchiveReader } from '../../src/main/components/archives';
import { LaunchBoxCatalogue, LaunchBoxProvider } from '../../src/main/plugins/implementations/launchbox';
import { LibretroProvider } from '../../src/main/plugins/implementations/libretro';
import { RetroPieExporter } from '../../src/main/plugins/implementations/retropie';
import { createTestImageCache } from '../helpers/image-cache';
import { createBuiltinConfigurations } from '../../src/main/desktop/builtin-configurations';
import type { PluginConfiguration } from '../../src/main/plugins/configuration/plugin-configuration';
import type { MappingConfigurationSnapshot } from '../../src/contracts/plugins/configuration';

test('built-in configurations are registered directly and expose live typed mappings', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-registration-'));
  try {
    const plugins = createBuiltinConfigurations(root);
    const { launchbox, libretro, retropie } = plugins;
    const configurations = new Registry<PluginConfiguration<MappingConfigurationSnapshot>>();
    for (const configuration of Object.values(plugins)) {
      configurations.register(configuration);
    }
    assert.equal(configurations.require('launchbox'), launchbox);
    assert.equal(configurations.require('libretro'), libretro);
    assert.equal(configurations.require('retropie'), retropie);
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
    configurations.require('launchbox').save({ nes: ['Custom platform'] });
    configurations.require('libretro').save({ nes: 'Custom Art' });
    configurations.require('retropie').save({ nes: 'custom-folder' });
    assert.deepEqual(plugins.launchbox.snapshot().mappings.nes, ['Custom platform']);
    assert.equal(plugins.libretro.snapshot().mappings.nes, 'Custom Art');
    assert.equal(plugins.retropie.snapshot().mappings.nes, 'custom-folder');
    retropie.reset();
    assert.equal(plugins.retropie.snapshot().mappings.nes, 'nes');
    assert.equal(plugins.libretro.snapshot().mappings.nes, 'Custom Art');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('configuration identities match the actual built-in capabilities', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rh-plugin-identities-'));
  try {
    const configurations = createBuiltinConfigurations(root);
    const unused = (): never => assert.fail('Identity discovery must not access the library or catalogue');
    const artwork = createTestImageCache(path.join(root, 'artwork'));
    const repository = {
      beginLaunchBoxImport: unused,
      addLaunchBoxGame: unused,
      finishLaunchBoxImport: unused,
      abortLaunchBoxImport: unused,
      searchLaunchBox: unused,
      getLaunchBoxGame: unused
    };
    const launchbox = new LaunchBoxProvider(repository);
    const catalogue = new LaunchBoxCatalogue(
      repository,
      new ZipArchiveReader({ maxArchiveBytes: 1024, maxEntryBytes: 1024 }),
      new HttpClient()
    );
    const libretro = new LibretroProvider(artwork);
    const retropie = new RetroPieExporter(new ExportInputPreparer({ queryLibrary: unused }), artwork);
    for (const [configuration, capability] of [
      [configurations.launchbox, launchbox],
      [configurations.launchbox, catalogue],
      [configurations.libretro, libretro],
      [configurations.retropie, retropie]
    ] as const) {
      assert.equal(configuration.id, capability.id);
      assert.equal(configuration.name, capability.name);
      assert.equal(configuration.snapshot().pluginId, capability.id);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
