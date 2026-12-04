import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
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
    const configuration = new JsonConfigurationFile(file, 100);
    const small = new JsonConfigurationFile(file, 1);
    assert.throws(() => configuration.read(), JsonConfigurationFile.isMissing);
    configuration.write({ value: 1 });
    assert.deepEqual(configuration.read(), { value: 1 });
    configuration.write({ value: 2 });
    assert.deepEqual(configuration.read(), { value: 2 });
    assert.throws(() => small.read(), /Invalid configuration file/);
    assert.throws(() => small.write({ value: 3 }), /size limit/);
    assert.throws(() => configuration.write(undefined), /Invalid configuration value/);
    assert.deepEqual(readdirSync(directory), ['settings.json']);
    assert.equal(readFileSync(file, 'utf8'), '{\n  "value": 2\n}\n');
    writeFileSync(file, '{invalid');
    assert.throws(() => configuration.read(), SyntaxError);
    const folder = path.join(directory, 'folder');
    mkdirSync(folder);
    const invalid = new JsonConfigurationFile(folder, 100);
    assert.throws(() => invalid.read(), /Invalid configuration file/);
    assert.throws(() => invalid.write({}), /not a regular file/);
    assert.throws(
      () => new JsonConfigurationFile(path.join(file, 'child.json'), 100).read(),
      /not a regular directory/
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test(
  'configuration files reject symlinked files and immediate parent directories',
  { skip: process.platform === 'win32' },
  () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'retrohandler-json-links-'));
    try {
      const directory = path.join(root, 'actual');
      mkdirSync(directory);
      const actual = path.join(directory, 'settings.json');
      writeFileSync(actual, '{"value":1}');
      const link = path.join(root, 'link.json');
      const linkedDirectory = path.join(root, 'linked');
      symlinkSync(actual, link);
      symlinkSync(directory, linkedDirectory, 'dir');
      for (const file of [link, path.join(linkedDirectory, 'settings.json')]) {
        const configuration = new JsonConfigurationFile(file);
        assert.throws(() => configuration.read(), /not a regular/);
        assert.throws(() => configuration.write({ value: 2 }), /not a regular/);
        assert.equal(readFileSync(actual, 'utf8'), '{"value":1}');
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
);

test('URL path segments reject traversal, separators and ambiguous encoded paths', () => {
  assert.ok(isSafeUrlPathSegment('Nintendo - NES'));
  assert.ok(isSafeUrlPathSegment('Game (Europe).png'));
  for (const value of [null, 1, '', '.', '..', '../Game.png', 'a/b', 'a\\b', '%2f', 'a\u0000b']) {
    assert.equal(isSafeUrlPathSegment(value), false);
  }
});
