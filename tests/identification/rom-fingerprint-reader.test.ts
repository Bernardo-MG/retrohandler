import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { RomFingerprintReader } from '../../src/main/identification/rom/rom-fingerprint-reader';

const missing = { id: 'rom', source: '', folder: '', filename: 'Game.UNKNOWN' };

test('unsupported extensions do not resolve the source', async () => {
  const reader = new RomFingerprintReader([]);
  assert.equal(await reader.read(missing), null);
});

test('cancellation takes precedence over unsupported extensions', async () => {
  const controller = new AbortController();
  controller.abort();
  const reader = new RomFingerprintReader([]);
  await assert.rejects(reader.read(missing, controller.signal), { name: 'AbortError' });
});

test('fingerprinting selects the first matching strategy using a normalized extension', async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'rh-fingerprint-reader-'));
  try {
    const root = await realpath(temporary);
    const target = { id: 'rom', source: root, folder: root, filename: 'Game.NES' };
    await writeFile(path.join(root, target.filename), 'rom');
    const calls: string[] = [];
    const reader = new RomFingerprintReader([
      {
        supports: (extension) => extension === '.zip',
        fingerprint: async () => assert.fail('Unsupported strategy ran')
      },
      {
        supports: (extension) => extension === '.nes',
        fingerprint: async () => {
          calls.push('first');
          return null;
        }
      },
      {
        supports: () => true,
        fingerprint: async () => assert.fail('Later strategy ran')
      }
    ]);
    assert.equal(await reader.read(target), null);
    assert.deepEqual(calls, ['first']);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
