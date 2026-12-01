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
import { decodeLenientXmlText, readLenientXmlTag } from '../../src/main/components/xml/lenient-xml-text';
import { XmlRecordBuffer } from '../../src/main/components/xml/xml-record-buffer';

test('literal XML record buffering handles split tags and multiple records', () => {
  const buffer = new XmlRecordBuffer('Record', 100);
  assert.deepEqual([...buffer.consume('<Root><Rec')], []);
  assert.deepEqual([...buffer.consume('ord>first</Rec')], []);
  assert.deepEqual([...buffer.consume('ord><Record>second</Record></Root>')], [
    '<Record>first</Record>',
    '<Record>second</Record>'
  ]);
  buffer.assertComplete();
});

test('literal XML record buffering rejects declarations, oversized and truncated records', () => {
  const declarations = new XmlRecordBuffer('Record', 100);
  assert.deepEqual([...declarations.consume('<!DOC')], []);
  assert.throws(() => [...declarations.consume('TYPE root>')], /entities/);
  const complete = new XmlRecordBuffer('Record', 18);
  assert.throws(() => [...complete.consume('<Record>é</Record>')], /Oversized/);
  const incomplete = new XmlRecordBuffer('Record', 18);
  assert.throws(() => [...incomplete.consume('<Record>12345678901')], /Oversized/);
  const truncated = new XmlRecordBuffer('Record', 100);
  assert.deepEqual([...truncated.consume('<Record>unfinished')], []);
  assert.throws(() => truncated.assertComplete(), /Truncated/);
});

test('lenient XML text decodes known entities without expanding unknown entities', () => {
  assert.equal(decodeLenientXmlText('  <![CDATA[<b>Text</b>]]> &quot;&apos;&gt;&lt;&amp;  '), `Text "'><&`);
  assert.equal(decodeLenientXmlText('&#65; &#x42; &#0; &#xD800; &#1114112; &unknown;'), 'A B    &unknown;');
  assert.equal(readLenientXmlTag('<NAME> A &amp; B </NAME>', 'Name'), 'A & B');
  assert.equal(readLenientXmlTag('<Other/>', 'Name'), '');
});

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
