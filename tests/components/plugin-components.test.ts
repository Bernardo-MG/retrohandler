import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  isMissingConfiguration,
  readConfiguration,
  writeConfiguration
} from '../../src/main/components/filesystem/json-configuration-file';
import { parseGithubTree } from '../../src/main/components/http/github-tree';
import { isSafeUrlPathSegment } from '../../src/main/components/http/url-path-segment';
import { mappingRecord } from '../../src/main/components/validation/mapping-record';

test('GitHub tree decoding ignores invalid entries and rejects incomplete responses', () => {
  const valid = { path: 'image.png', type: 'blob' };
  assert.deepEqual(parseGithubTree(JSON.stringify({ tree: [valid, null, 3, { path: 'missing' }] })), [valid]);
  for (const data of [null, {}, { truncated: true, tree: [] }, { tree: 'invalid' }]) {
    assert.throws(() => parseGithubTree(JSON.stringify(data)), /incomplete/);
  }
  assert.throws(() => parseGithubTree('{invalid'), SyntaxError);
});

test('mapping validation creates frozen records and rejects unsafe keys and prototypes', () => {
  const mappings = mappingRecord({ nes: ' NES ' }, (value) => String(value).trim());
  assert.equal(mappings.nes, 'NES');
  assert.equal(Object.getPrototypeOf(mappings), null);
  assert.ok(Object.isFrozen(mappings));
  for (const value of [null, 1, [], Object.create({ nes: 'NES' }), { constructor: 'NES' }, { NES: 'NES' }]) {
    assert.throws(() => mappingRecord(value, String), /Invalid/);
  }
});

test('configuration file component bounds reads and writes and replaces JSON without temporary leftovers', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-json-'));
  try {
    const directory = path.join(root, 'config');
    const file = path.join(directory, 'settings.json');
    assert.throws(() => readConfiguration(file, 100), isMissingConfiguration);
    writeConfiguration(file, { value: 1 }, 100);
    assert.deepEqual(readConfiguration(file, 100), { value: 1 });
    writeConfiguration(file, { value: 2 }, 100);
    assert.deepEqual(readConfiguration(file, 100), { value: 2 });
    assert.throws(() => readConfiguration(file, 1), /Invalid configuration file/);
    assert.throws(() => writeConfiguration(file, { value: 3 }, 1), /size limit/);
    assert.deepEqual(readdirSync(directory), ['settings.json']);
    assert.equal(readFileSync(file, 'utf8'), '{\n  "value": 2\n}\n');
    writeFileSync(file, '{invalid');
    assert.throws(() => readConfiguration(file, 100), SyntaxError);
    const folder = path.join(directory, 'folder');
    mkdirSync(folder);
    assert.throws(() => readConfiguration(folder, 100), /Invalid configuration file/);
    assert.throws(() => writeConfiguration(folder, {}, 100), /not a regular file/);
    assert.throws(() => readConfiguration(path.join(file, 'child.json'), 100), /not a regular directory/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('URL path segments reject traversal, separators and ambiguous encoded paths', () => {
  assert.ok(isSafeUrlPathSegment('Nintendo - NES'));
  assert.ok(isSafeUrlPathSegment('Game (Europe).png'));
  for (const value of [null, 1, '', '.', '..', '../Game.png', 'a/b', 'a\\b', '%2f', 'a\u0000b']) {
    assert.equal(isSafeUrlPathSegment(value), false);
  }
});
