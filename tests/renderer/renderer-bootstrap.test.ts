import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SettingsSnapshot } from '../../src/contracts/settings/settings';
import { defaultSettings } from '../../src/contracts/settings/default-settings';
import { initializeApplication } from '../../src/renderer/app/bootstrap';
import { desktopApi } from '../../src/renderer/api/desktop-api';

async function withDesktop(
  getSettings: () => Promise<SettingsSnapshot>,
  run: () => Promise<void>
): Promise<void> {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { retrohandler: { getSettings } }
  });
  try {
    await run();
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('application bootstrap hydrates settings through the desktop bridge', async () => {
  const initial: SettingsSnapshot = { settings: defaultSettings(), warning: 'Saved warning' };
  initial.settings.library.search = 'saved search';
  await withDesktop(
    async () => initial,
    async () => {
      assert.equal(await desktopApi().getSettings(), initial);
      assert.equal(await initializeApplication(), initial);
    }
  );
});

test('failed settings hydration preserves the default-settings fallback and error notice', async () => {
  await withDesktop(
    async () => {
      throw new Error('Settings unavailable');
    },
    async () => {
      const result = await initializeApplication();
      assert.deepEqual(result.settings, defaultSettings());
      assert.match(result.warning ?? '', /Could not load application preferences:.*Settings unavailable/);
    }
  );
});
