import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GameListDocument, GameListMerger } from '../../src/main/components/emulationstation';

const doc = (records: string) => `<gameList>${records}</gameList>`;
const resolvePath = (value: string): string | null => {
  if (value.startsWith('/target/games/')) return value.slice('/target/games/'.length);
  if (value.startsWith('./')) return value.slice(2);
  return null;
};

const merger = new GameListMerger(resolvePath);

test('gamelist writer accepts caller-supplied paths and escapes metadata', () => {
  const xml = GameListDocument.fromEntries([
    {
      path: './nested/A&B.zip',
      name: 'A < B',
      image: '../covers/A&B.png',
      released: '2000-02-29'
    }
  ]).toXml();
  const [record] = GameListDocument.parse(xml).records;
  assert.deepEqual(
    Array.from(record.children, (field) => [field.tagName, field.textContent]),
    [
      ['path', './nested/A&B.zip'],
      ['name', 'A < B'],
      ['image', '../covers/A&B.png'],
      ['releasedate', '20000229T000000']
    ]
  );
  assert.equal(record.tagName, 'game');
});

test('gamelist parser exposes DOM elements and preserves decoded text', () => {
  const xml = doc('<!--keep--><folder><path>./extras</path><name><![CDATA[A & B]]></name></folder>');
  const document = GameListDocument.parse(xml);
  const [record] = document.records;
  assert.equal(record.tagName, 'folder');
  assert.equal(record.children.item(1)?.textContent, 'A & B');
  assert.equal(document.toXml(), xml);
});

test('gamelist merger uses a target-specific path resolver and preserves original paths', () => {
  const existing = doc(
    '<!--keep--><game><path>/target/games/A.zip</path><name>Old</name><favorite>true</favorite></game>'
  );
  const generated = GameListDocument.fromEntries([{ path: './A.zip', name: 'New' }]);
  const merged = merger.merge(GameListDocument.parse(existing), generated);
  assert.equal(merged, existing.replace('<name>Old</name>', '<name>New</name>'));
  assert.equal(merger.merge(GameListDocument.parse(merged), generated), merged);
});

test('gamelist merger honors field preservation policy and rejects unresolved collisions', () => {
  const existing = doc('<game><path>./A.zip</path><name>Scraped</name></game>');
  const generated = GameListDocument.fromEntries([{ path: './A.zip', name: 'A' }]);
  assert.equal(
    merger.merge(GameListDocument.parse(existing), generated, {
      shouldPreserveField: ({ normalizedPath, incoming, existing: fields }) =>
        normalizedPath === 'A.zip' &&
        incoming.tagName === 'name' &&
        fields.some((field) => field.textContent?.trim())
    }),
    existing
  );
  assert.throws(
    () => merger.merge(GameListDocument.parse(existing.replace('./A.zip', '/elsewhere/A.zip')), generated),
    /Unmapped existing ROM path/
  );
});

test('gamelist parser rejects invalid structures rather than repairing them', () => {
  for (const xml of [
    doc('<game><name>Missing path</name></game>'),
    doc('<game><path>./A.zip</path><path>./B.zip</path></game>'),
    doc('<unknown/>'),
    '<!DOCTYPE gameList><gameList/>',
    '<?xml version="1.1"?><gameList/>',
    '<?xml version="1.0" encoding="ISO-8859-1"?><gameList/>',
    '<gameList xmlns="urn:example"/>',
    '<gameList a="1" a="2"/>',
    doc('<game><path>./A.zip</path><name>bad & value</name></game>'),
    doc('<game><path>./A.zip</path><name>&#0;</name></game>'),
    doc('<game><path>./A.zip</path><name>&unknown;</name></game>'),
    doc('<game><path>./A.zip</path><name><nested/></name></game>'),
    doc('<game><path>./A.zip</path><?other test?></game>')
  ]) {
    assert.throws(() => GameListDocument.parse(xml), /Malformed or unsupported gamelist XML/);
  }
});

test('document and merger instances preserve independent documents across repeated merges', () => {
  const first = GameListDocument.parse(doc('<game><path>./A.zip</path><name>Old A</name></game>'));
  const second = GameListDocument.parse(doc('<game><path>./B.zip</path><name>Old B</name></game>'));
  const generated = GameListDocument.fromEntries([{ path: './A.zip', name: 'New A' }]);
  assert.equal(first.records[0].children.item(0)?.textContent, './A.zip');
  assert.equal(first.records[0].children.item(1)?.textContent, 'Old A');
  assert.equal(merger.merge(first, generated), first.toXml().replace('Old A', 'New A'));
  const result = merger.merge(second, generated);
  assert.match(result, /Old B/);
  assert.match(result, /New A/);
  assert.equal(GameListDocument.parse(result).records.length, 2);
  assert.match(first.toXml(), /Old A/);
});

test('gamelist serialization preserves field order, whitespace and empty-field omission', () => {
  const generated = GameListDocument.fromEntries([
    {
      path: './A.zip',
      name: ' A & B ',
      description: ' ',
      image: null,
      released: '1992',
      developer: 'Studio',
      publisher: '',
      genre: 'Action'
    }
  ]);
  assert.equal(
    generated.toXml(),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<gameList>',
      '  <game>',
      '    <path>./A.zip</path>',
      '    <name> A &amp; B </name>',
      '    <releasedate>19920101T000000</releasedate>',
      '    <developer>Studio</developer>',
      '    <genre>Action</genre>',
      '  </game>',
      '</gameList>',
      ''
    ].join('\n')
  );
});

test('gamelist merge rejects ambiguous destinations but leaves unrelated duplicates alone', () => {
  const generated = GameListDocument.fromEntries([{ path: './A.zip', name: 'New' }]);
  const record = (reference: string, tag = 'game') =>
    `<${tag}><path>${reference}</path><name>Old</name></${tag}>`;
  for (const records of [
    record('./A.zip') + record('/target/games/A.zip'),
    record('./A.zip') + record('./a.zip'),
    record('./a.zip'),
    record('./A.zip', 'folder'),
    record('./A.zip') + record('./A.zip') + record('./A.zip')
  ]) {
    assert.throws(
      () => merger.merge(GameListDocument.parse(doc(records)), generated),
      /Ambiguous existing ROM path/
    );
  }
  const unrelated = record('./B.zip') + record('./b.zip');
  const existing = doc(unrelated + record('./A.zip'));
  const merged = merger.merge(GameListDocument.parse(existing), generated);
  assert.ok(merged.includes(unrelated));
  assert.match(merged, /<name>New<\/name>/);
});
