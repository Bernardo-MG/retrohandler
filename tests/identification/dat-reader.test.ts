import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatCatalogueReader } from '../../src/main/identification/dat/dat-catalogue-reader';

const datReader = new DatCatalogueReader();
const rom = (size = '12', name = 'real.nes') => `<rom name="${name}" size="${size}" crc="12345678"/>`;
const dat = (body: string) => `<datafile><game name="Game">${body}</game></datafile>`;

test('DAT ignores commented-out ROM records and CDATA markup', () => {
  const parsed = datReader.parse(
    dat(`<!-- ${rom('12', 'fake.nes')} --><![CDATA[${rom('12', 'fake2.nes')}]]>${rom()}`)
  );
  assert.deepEqual(
    parsed.games.flatMap((game) => game.entries.map((entry) => entry.filename)),
    ['real.nes']
  );
});

test('DAT refuses a catalogue containing only commented-out games', () => {
  assert.throws(
    () => datReader.parse(`<datafile><!-- <game name="Fake">${rom()}</game> --></datafile>`),
    /DAT/
  );
});

test('DAT rejects entity and DTD declarations', () => {
  assert.throws(() => datReader.parse(`<!DOCTYPE datafile>${dat(rom())}`), /DTD/);
  assert.throws(() => datReader.parse(`<!ENTITY example "test">${dat(rom())}`), /malformed/);
});

test('DAT file import rejects directories and oversized files and reads normal files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-dat-reader-'));
  try {
    await assert.rejects(datReader.read(root));
    const file = path.join(root, 'test.dat');
    await writeFile(file, dat(rom()));
    assert.deepEqual((await datReader.read(file)).name, 'test.dat');
    assert.equal((await datReader.read(file)).games[0].entries.length, 1);
    await writeFile(file, dat(rom()).replace('<datafile>', '<datafile><header><name> </name></header>'));
    assert.equal((await datReader.read(file)).name, 'test.dat');
    const handle = await open(file, 'r+');
    try {
      await handle.truncate(64 * 1024 * 1024 + 1);
    } finally {
      await handle.close();
    }
    await assert.rejects(datReader.read(file), /64 MiB/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('DAT refuses incomplete root and unfinished comment or CDATA', () => {
  assert.throws(() => datReader.parse(dat(rom()).replace('</datafile>', '')), /Incomplete/);
  assert.throws(() => datReader.parse(dat(`<!-- ${rom()}`)), /Incomplete/);
  assert.throws(() => datReader.parse(dat(`<![CDATA[${rom()}`)), /Incomplete/);
});

test('DAT validates the entire document and rejects invalid entities and nested fake records', () => {
  for (const xml of [
    dat(rom()) + '<extra/>',
    dat(rom()).replace('</game>', '</machine>'),
    dat(rom()).replace('Game', 'A & B'),
    dat(rom()).replace('Game', '&unknown;'),
    dat(rom()).replace('Game', '&#0;'),
    '<outer>' + dat(rom()) + '</outer>'
  ]) {
    assert.throws(() => datReader.parse(xml));
  }
  assert.throws(() => datReader.parse(dat(`<extension>${rom()}</extension>`)), /DAT/);
});

test('DAT streaming read decodes UTF-8 characters and entities across file chunks', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-dat-chunks-'));
  try {
    const file = path.join(root, 'test.dat');
    const prefix = '<datafile><header><name>';
    const xml =
      prefix.padEnd(64 * 1024 - 1, ' ') +
      'é &amp; <![CDATA[<literal>]]></name></header><machine name="A &amp; B">' +
      rom('12', 'é.nes') +
      '</machine></datafile>';
    await writeFile(file, xml);
    const parsed = await datReader.read(file);
    assert.equal(parsed.name, 'é & <literal>');
    assert.equal(parsed.games[0].name, 'A & B');
    assert.equal(parsed.games[0].entries[0].filename, 'é.nes');
    assert.deepEqual(parsed, datReader.parse(xml));
    await writeFile(file, Buffer.concat([Buffer.from('<datafile>'), Buffer.from([0xff])]));
    await assert.rejects(datReader.read(file));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('DAT imports bounded explicit game metadata, not nested records or conflicting scalar fields', async () => {
  const xml = `<datafile><header><name>Test DAT</name><year>2025</year></header>
    <game name="Game (USA)">
      <description>Game &amp; Friends</description><publisher><![CDATA[Studio & Co]]></publisher>
      <year>1999</year><language>En,Fr</language><region>Europe</region>
      <version>1</version><version>2</version><version>1</version>
      <synopsis><nested>Invalid synopsis</nested></synopsis>
      <developer>${'x'.repeat(8193)}</developer><extension><players>4</players></extension>
      ${rom()}
    </game><machine name="Other"><title>Other title</title>${rom()}</machine></datafile>`;
  const expected = [
    {
      description: 'Game & Friends',
      publisher: 'Studio & Co',
      year: '1999',
      language: 'En,Fr',
      region: 'Europe'
    },
    { title: 'Other title' }
  ];
  assert.deepEqual(
    datReader.parse(xml).games.map((game) => game.metadata),
    expected
  );
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-dat-metadata-'));
  try {
    const file = path.join(root, 'test.dat');
    await writeFile(file, xml);
    assert.deepEqual(await datReader.read(file), datReader.parse(xml));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
