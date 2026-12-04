import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LaunchBoxGame } from '../../src/main/contracts/persistence';
import { LaunchBoxGameParser } from '../../src/main/plugins/implementations/launchbox/launchbox-game-parser';
import { LaunchBoxXmlReader } from '../../src/main/plugins/implementations/launchbox/launchbox-xml-reader';

const sample = (name = 'Sonic &amp; Knuckles', overview = 'Good &amp; old') =>
  `<Game><DatabaseID>17</DatabaseID><Name>${name}</Name><Platform>NES</Platform><ReleaseDate>1992-03-01T00:00:00</ReleaseDate><Overview>${overview}</Overview><Developer>Studio</Developer></Game>`;

function parse(...chunks: string[]): LaunchBoxGame[] {
  const parser = new LaunchBoxGameParser();
  const games = chunks.flatMap((chunk) => parser.write(chunk));
  parser.finish();
  return games;
}

function chunksOf(xml: string, size = 64 * 1024): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < xml.length; offset += size) {
    chunks.push(xml.slice(offset, offset + size));
  }
  return chunks;
}

test('LaunchBox extracts decoded fields and accepts records split at any character', () => {
  const game = sample('Sonic &amp; Knuckles', '<![CDATA[<literal>]]> &#65; <b>nested</b>');
  const fallback = '<Game><ID>18</ID><Title>Fallback</Title><Platform>NES</Platform></Game>';
  const xml = `<LaunchBox><!-- ${game} --><![CDATA[${fallback}]]>${game}${fallback}</LaunchBox>`;
  const expected = parse(xml);
  assert.equal(expected.length, 2);
  assert.equal(expected[0].title, 'Sonic & Knuckles');
  assert.equal(expected[0].released, '1992-03-01');
  assert.equal(expected[0].description, '<literal> A nested');
  assert.equal(expected[1].id, 18);
  assert.equal(expected[1].title, 'Fallback');
  for (let split = 0; split <= xml.length; split++) {
    assert.deepEqual(parse(xml.slice(0, split), xml.slice(split)), expected, `split at ${split}`);
  }
  assert.deepEqual(parse('<Game><DatabaseID>2</DatabaseID><Name>Empty</Name></Game>'), []);
});

test('LaunchBox rejects malformed XML, DTDs, invalid entities and incomplete documents', () => {
  for (const xml of [
    '<LaunchBox>' + sample(),
    '<LaunchBox>' + sample() + '</WrongRoot>',
    sample() + sample(),
    sample('A & B'),
    sample('&unknown;'),
    sample('&#0;'),
    '<?xml version="1.0" encoding="UTF-16"?>' + sample()
  ]) {
    assert.throws(() => parse(...chunksOf(xml, 7)));
  }
  assert.throws(() => parse('<!DOC', 'TYPE Game [<!ENTITY x "bad">]>', sample()), /entities/);
});

test('LaunchBox bounds each original UTF-8 record, including split opening tags and multibyte text', () => {
  const limit = 256 * 1024;
  const overhead = Buffer.byteLength(sample('Game', ''));
  const exact = sample('Game', 'a'.repeat(limit - overhead));
  assert.equal(Buffer.byteLength(exact), limit);
  assert.equal(parse(...chunksOf(exact)).length, 1);
  assert.equal(parse('<Ga', ...chunksOf(exact.slice(3))).length, 1);
  const tag = '<Game\r\n flag="yes">';
  const bounded = sample('Game', 'a'.repeat(limit - overhead - (tag.length - '<Game>'.length))).replace(
    '<Game>',
    tag
  );
  assert.equal(Buffer.byteLength(bounded), limit);
  assert.equal(parse('<Game\r', ...chunksOf(bounded.slice(6))).length, 1);
  assert.throws(() => parse(...chunksOf(sample('Game', 'a'.repeat(limit - overhead + 1)))), /Oversized/);
  const multibyte = sample('Game', 'é'.repeat(Math.floor((limit - overhead) / 2) + 1));
  assert.ok(multibyte.length < limit);
  assert.throws(() => parse(...chunksOf(multibyte)), /Oversized/);
  const parser = new LaunchBoxGameParser();
  parser.write('<LaunchBox><Game><Overview>');
  assert.throws(() => {
    for (const chunk of chunksOf('a'.repeat(limit))) {
      parser.write(chunk);
    }
  }, /Oversized/);
});

test('LaunchBox bounds unfinished parser tokens outside game records', () => {
  const parser = new LaunchBoxGameParser();
  parser.write('<LaunchBox><!--');
  assert.throws(() => {
    for (const chunk of chunksOf('x'.repeat(1024 * 1024 + 1))) {
      parser.write(chunk);
    }
  }, /Oversized XML token/);
});

test('LaunchBox reader preserves split UTF-8 characters and rejects invalid encoding', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-chunks-'));
  try {
    const file = path.join(root, 'Metadata.xml');
    const prefix = '<LaunchBox>';
    const gamePrefix = '<Game><ID>31</ID><Name>';
    await writeFile(
      file,
      prefix.padEnd(64 * 1024 - 1 - gamePrefix.length, ' ') +
        gamePrefix +
        'é &amp; 😀</Name><Platform>NES</Platform></Game></LaunchBox>'
    );
    const reader = new LaunchBoxXmlReader();
    const games: LaunchBoxGame[] = [];
    for await (const game of await reader.open(file)) {
      games.push(game);
    }
    assert.equal(games.length, 1);
    assert.equal(games[0].title, 'é & 😀');
    await writeFile(file, Buffer.concat([Buffer.from('<LaunchBox>'), Buffer.from([0xff])]));
    await assert.rejects(async () => {
      for await (const game of await reader.open(file)) {
        games.push(game);
      }
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
