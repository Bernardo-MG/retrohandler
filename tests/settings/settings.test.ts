import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { JsonConfigurationFile } from '../../src/main/components/filesystem/json-configuration-file';
import { defaultSettings } from '../../src/settings/default-settings';
import { SettingsStore } from '../../src/main/settings/settings-store';
import { validateSettings, validateSettingsPatch } from '../../src/main/settings/settings-validation';
import { restoreWindowBounds } from '../../src/main/settings/window-bounds';

function fixture(run: (root: string, file: string) => void) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-settings-'));
  try {
    run(root, path.join(root, 'settings.json'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('application defaults select the existing built-in plugin IDs', () => {
  const settings = defaultSettings();
  assert.equal(settings.export.exporterId, 'retropie');
  assert.equal(settings.metadata.artwork, 'libretro');
  assert.equal(settings.metadata.startWith, 'manual');
});

test('a missing settings file starts with independent defaults', () =>
  fixture((_root, file) => {
    const store = new SettingsStore(new JsonConfigurationFile(file));
    assert.deepEqual(store.snapshot(), { settings: defaultSettings(), warning: null });
    const copy = store.snapshot().settings;
    copy.export.overrides.nes = 'wrong';
    copy.appearance.theme = 'light';
    assert.deepEqual(store.snapshot().settings, defaultSettings());
    assert.equal(existsSync(file), false);
  }));

test('library, export, metadata, appearance and window preferences survive a new store', () =>
  fixture((root, file) => {
    const store = new SettingsStore(new JsonConfigurationFile(file));
    const library = {
      ...defaultSettings().library,
      search: 'Mario',
      systemId: 'nes',
      sort: 'bytes' as const,
      descending: true,
      identification: 'verified' as const,
      view: 'grid' as const
    };
    const exportOptions = {
      destination: path.join(root, 'retropie'),
      includeArtwork: false,
      overrides: { nes: 'nes', snes: 'snes' }
    };
    store.update({
      library,
      export: exportOptions,
      appearance: { theme: 'system' },
      metadata: { startWith: 'launchbox', artwork: 'saved-only' }
    });
    const window = {
      bounds: {
        x: -1200,
        y: 40,
        width: 1200,
        height: 800
      },
      maximized: true
    };
    store.saveWindow(window);
    const restored = new SettingsStore(new JsonConfigurationFile(file)).snapshot().settings;
    assert.deepEqual(restored, {
      version: 1,
      library,
      export: exportOptions,
      appearance: { theme: 'system' },
      metadata: { startWith: 'launchbox', artwork: 'saved-only' },
      window
    });
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), restored);
    assert.deepEqual(readdirSync(root), ['settings.json']);
  }));

test('section updates preserve all unrelated preferences', () =>
  fixture((root, file) => {
    const store = new SettingsStore(new JsonConfigurationFile(file));
    store.update({ library: { ...defaultSettings().library, view: 'grid' } });
    store.update({ export: { ...defaultSettings().export, destination: path.join(root, 'export') } });
    store.saveWindow({
      bounds: {
        x: 5,
        y: 10,
        width: 1000,
        height: 700
      },
      maximized: true
    });
    store.update({ appearance: { theme: 'light' } });
    const saved = new SettingsStore(new JsonConfigurationFile(file)).snapshot().settings;
    assert.equal(saved.library.view, 'grid');
    assert.equal(saved.export.destination, path.join(root, 'export'));
    assert.equal(saved.window.maximized, true);
    assert.equal(saved.appearance.theme, 'light');
  }));

test('invalid settings patches are rejected before touching the current file', () =>
  fixture((_root, file) => {
    const store = new SettingsStore(new JsonConfigurationFile(file));
    store.update({ appearance: { theme: 'light' } });
    const previous = readFileSync(file);
    const invalid: unknown[] = [
      null,
      [],
      {},
      { version: 2 },
      { window: { bounds: null, maximized: false } },
      { appearance: { theme: 'blue' } },
      { appearance: { theme: 'dark', unexpected: true } },
      { library: { ...defaultSettings().library, sort: 'wrong' } },
      { library: { ...defaultSettings().library, search: 'a'.repeat(257) } },
      { library: { ...defaultSettings().library, systemId: '../roms' } },
      { library: { ...defaultSettings().library, identification: 'made-up' } },
      { export: { ...defaultSettings().export, destination: '../outside' } },
      { export: { ...defaultSettings().export, overrides: { nes: 'bad\0value' } } },
      { export: { ...defaultSettings().export, overrides: JSON.parse('{"__proto__":"nes"}') } },
      { metadata: { startWith: '../invalid', artwork: 'libretro' } },
      { metadata: { startWith: 'manual', artwork: '' } },
      { export: { ...defaultSettings().export, exporterId: '../invalid' } },
      { export: { ...defaultSettings().export, exporterId: undefined } }
    ];
    for (const candidate of invalid) {
      assert.throws(() => store.update(candidate), /Invalid application settings/);
    }
    assert.throws(
      () =>
        store.saveWindow({
          bounds: {
            x: 0,
            y: 0,
            width: 0,
            height: 600
          },
          maximized: false
        }),
      /Invalid/
    );
    assert.deepEqual(readFileSync(file), previous);
    assert.equal(store.snapshot().settings.appearance.theme, 'light');
  }));

test('full settings validation rejects unsupported schemas and unknown fields', () => {
  assert.deepEqual(validateSettings(defaultSettings()), defaultSettings());
  assert.throws(() => validateSettings({ ...defaultSettings(), version: 0 }), /Unsupported/);
  assert.throws(() => validateSettings({ ...defaultSettings(), unexpected: true }), /Invalid/);
  assert.deepEqual(
    validateSettingsPatch({ export: { ...defaultSettings().export, overrides: { nes: 'nes' } } }),
    { export: { ...defaultSettings().export, overrides: { nes: 'nes' } } }
  );
});

test('arbitrary valid capability IDs survive settings persistence', () =>
  fixture((_root, file) => {
    const store = new SettingsStore(new JsonConfigurationFile(file));
    const metadata = { startWith: 'metadata-provider', artwork: 'artwork-provider' };
    const exportOptions = { ...defaultSettings().export, exporterId: 'another-exporter' };
    store.update({ metadata, export: exportOptions });
    const restored = new SettingsStore(new JsonConfigurationFile(file)).snapshot();
    assert.equal(restored.warning, null);
    assert.deepEqual(restored.settings.metadata, metadata);
    assert.deepEqual(restored.settings.export, exportOptions);
  }));

test('a corrupt settings file is backed up byte for byte before recovery', () =>
  fixture((root, file) => {
    const bad = '{invalid json';
    writeFileSync(file, bad);
    const store = new SettingsStore(new JsonConfigurationFile(file));
    assert.deepEqual(store.snapshot().settings, defaultSettings());
    assert.match(store.snapshot().warning ?? '', /backed up/);
    const backup = readdirSync(root).find((name) => name.startsWith('settings.json.corrupt-'));
    assert.ok(backup);
    assert.equal(readFileSync(path.join(root, backup), 'utf8'), bad);
    store.update({ appearance: { theme: 'light' } });
    assert.equal(
      new SettingsStore(new JsonConfigurationFile(file)).snapshot().settings.appearance.theme,
      'light'
    );
    assert.equal(readFileSync(path.join(root, backup), 'utf8'), bad);
  }));

test('oversized settings are backed up without parsing and the configured limit remains enforced', () =>
  fixture((root, file) => {
    const data = Buffer.alloc(4097, 0x20);
    writeFileSync(file, data);
    const store = new SettingsStore(new JsonConfigurationFile(file, 4096));
    assert.match(store.snapshot().warning ?? '', /backed up/);
    const backup = readdirSync(root).find((name) => name.startsWith('settings.json.corrupt-'));
    assert.ok(backup);
    assert.deepEqual(readFileSync(path.join(root, backup)), data);
    store.reset();
    assert.deepEqual(
      new SettingsStore(new JsonConfigurationFile(file, 4096)).snapshot().settings,
      defaultSettings()
    );
  }));

test('a syntactically valid file with invalid values also recovers safely', () =>
  fixture((root, file) => {
    writeFileSync(file, JSON.stringify({ ...defaultSettings(), appearance: { theme: 'invalid' } }));
    const store = new SettingsStore(new JsonConfigurationFile(file));
    assert.equal(store.snapshot().settings.appearance.theme, 'dark');
    assert.ok(readdirSync(root).some((name) => name.startsWith('settings.json.corrupt-')));
  }));

test('a newer settings schema is not renamed, reset or overwritten', () =>
  fixture((root, file) => {
    const future = JSON.stringify({ version: 2, futurePreference: 'retain' });
    writeFileSync(file, future);
    const store = new SettingsStore(new JsonConfigurationFile(file));
    assert.match(store.snapshot().warning ?? '', /newer RetroHandler/);
    assert.throws(() => store.reset(), /newer RetroHandler/);
    assert.throws(() => store.update({ appearance: { theme: 'light' } }), /newer RetroHandler/);
    assert.equal(readFileSync(file, 'utf8'), future);
    assert.deepEqual(readdirSync(root), ['settings.json']);
  }));

test('failed writes do not change the in-memory settings or leave temporary files', () =>
  fixture((root, file) => {
    const store = new SettingsStore(new JsonConfigurationFile(file));
    store.update({ appearance: { theme: 'light' } });
    rmSync(file);
    mkdirSync(file); // A replacement directory must not be overwritten or removed.
    assert.throws(() => store.update({ appearance: { theme: 'system' } }), /regular file/);
    assert.equal(store.snapshot().settings.appearance.theme, 'light');
    assert.deepEqual(readdirSync(root), ['settings.json']);
  }));

test('settings reset does not delete the database, ROMs or artwork', () =>
  fixture((root, file) => {
    const database = path.join(root, 'retrohandler.sqlite');
    const artwork = path.join(root, 'artwork');
    const rom = path.join(root, 'game.zip');
    mkdirSync(artwork);
    writeFileSync(database, 'library');
    writeFileSync(rom, 'rom');
    writeFileSync(path.join(artwork, 'cover.png'), 'cover');
    const store = new SettingsStore(new JsonConfigurationFile(file));
    store.update({
      appearance: { theme: 'system' },
      export: { ...defaultSettings().export, destination: root }
    });
    store.saveWindow({
      bounds: {
        x: 5,
        y: 5,
        width: 1000,
        height: 700
      },
      maximized: true
    });
    assert.deepEqual(store.reset(), defaultSettings());
    assert.deepEqual(
      new SettingsStore(new JsonConfigurationFile(file)).snapshot().settings,
      defaultSettings()
    );
    assert.equal(readFileSync(database, 'utf8'), 'library');
    assert.equal(readFileSync(rom, 'utf8'), 'rom');
    assert.equal(readFileSync(path.join(artwork, 'cover.png'), 'utf8'), 'cover');
  }));

test('symlinked settings files are never read or overwritten', { skip: process.platform === 'win32' }, () =>
  fixture((root, file) => {
    const external = path.join(root, 'external.json');
    writeFileSync(external, JSON.stringify(defaultSettings()));
    symlinkSync(external, file);
    const store = new SettingsStore(new JsonConfigurationFile(file));
    assert.match(store.snapshot().warning ?? '', /not a regular file/);
    assert.throws(() => store.reset(), /disabled/);
    assert.deepEqual(JSON.parse(readFileSync(external, 'utf8')), defaultSettings());
  })
);

const primary = {
  x: 0,
  y: 0,
  width: 1920,
  height: 1040
};
const secondary = {
  x: -1600,
  y: 0,
  width: 1600,
  height: 900
};

test('window restoration preserves bounds on an attached secondary monitor', () => {
  const saved = {
    x: -1500,
    y: 40,
    width: 1200,
    height: 800
  };
  assert.deepEqual(restoreWindowBounds(saved, [primary, secondary], primary), saved);
});

test('window restoration clamps an off-screen or oversized window to an available display', () => {
  assert.deepEqual(
    restoreWindowBounds(
      {
        x: -1600,
        y: 0,
        width: 1200,
        height: 800
      },
      [primary],
      primary
    ),
    {
      x: 360,
      y: 120,
      width: 1200,
      height: 800
    }
  );
  assert.deepEqual(
    restoreWindowBounds(
      {
        x: 1800,
        y: 950,
        width: 2600,
        height: 1200
      },
      [primary],
      primary
    ),
    primary
  );
  const small = {
    x: 10,
    y: 10,
    width: 800,
    height: 500
  };
  assert.deepEqual(restoreWindowBounds(null, [small], small), small);
  assert.deepEqual(restoreWindowBounds(null, [primary], primary), {
    x: 320,
    y: 110,
    width: 1280,
    height: 820
  });
});

test('export mappings preserve exporter-specific values', () =>
  fixture((_root, file) => {
    const store = new SettingsStore(new JsonConfigurationFile(file));
    const preferences = {
      ...defaultSettings().export,
      overrides: { nes: 'NES / Arcade', snes: '../relative', custom: 'nul' }
    };
    store.update({ export: preferences });
    assert.deepEqual(
      new SettingsStore(new JsonConfigurationFile(file)).snapshot().settings.export,
      preferences
    );
  }));

test('obsolete persisted identification filters are cleared without losing other preferences', () => {
  for (const identification of ['unsupported', 'error']) {
    const settings = defaultSettings();
    const library = { ...settings.library, search: 'Mario', identification };
    assert.deepEqual(validateSettings({ ...settings, library }).library, {
      ...library,
      identification: null
    });
    assert.throws(() => validateSettingsPatch({ library }), /Invalid application settings/);
  }
});

test('persisted name sorting is normalized to ROM title without losing preferences', () => {
  const settings = defaultSettings();
  const library = { ...settings.library, search: 'Mario', sort: 'name', descending: true };
  assert.deepEqual(validateSettings({ ...settings, library }).library, { ...library, sort: 'title' });
  assert.throws(() => validateSettingsPatch({ library }), /Invalid application settings/);
});
