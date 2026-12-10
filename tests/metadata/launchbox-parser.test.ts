import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { LaunchBoxGame } from '../../src/main/plugins/implementations/launchbox/launchbox-types';
import { LaunchBoxParser } from '../../src/main/plugins/implementations/launchbox/launchbox-parser';

const sample = (name = 'Sonic &amp; Knuckles', overview = 'Good &amp; old') =>
  `<Game><DatabaseID>17</DatabaseID><Name>${name}</Name><Platform>NES</Platform><ReleaseDate>1992-03-01T00:00:00</ReleaseDate><Overview>${overview}</Overview><Developer>Studio</Developer></Game>`;

function parse(...chunks: string[]): LaunchBoxGame[] {
  const parser = new LaunchBoxParser();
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
  const parser = new LaunchBoxParser();
  parser.write('<LaunchBox><Game><Overview>');
  assert.throws(() => {
    for (const chunk of chunksOf('a'.repeat(limit))) {
      parser.write(chunk);
    }
  }, /Oversized/);
});

test('LaunchBox bounds unfinished parser tokens outside game records', () => {
  const parser = new LaunchBoxParser();
  parser.write('<LaunchBox><!--');
  assert.throws(() => {
    for (const chunk of chunksOf('x'.repeat(1024 * 1024 + 1))) {
      parser.write(chunk);
    }
  }, /Oversized XML token/);
});

test('LaunchBox parser streams UTF-8 records and rejects invalid input', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-reader-'));
  try {
    const file = path.join(root, 'Metadata.xml');
    const game = sample('é &amp; 😀');
    const xml = '<LaunchBox>'.padEnd(64 * 1024 - 1 - game.indexOf('é'), ' ') + game + '</LaunchBox>';
    await writeFile(file, xml);
    const records: LaunchBoxGame[] = [];
    for await (const record of new LaunchBoxParser().read(file, new AbortController().signal)) {
      records.push(record);
    }
    assert.deepEqual(records, parse(xml));
    assert.equal(records[0].title, 'é & 😀');

    const controller = new AbortController();
    controller.abort();
    await assert.rejects(new LaunchBoxParser().read(file, controller.signal).next(), { name: 'AbortError' });
    await assert.rejects(
      new LaunchBoxParser().read(root, new AbortController().signal).next(),
      /too large or unavailable/
    );
    await writeFile(file, Buffer.from([0xff]));
    await assert.rejects(new LaunchBoxParser().read(file, new AbortController().signal).next(), /UTF-8/i);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('LaunchBox file streams have independent parser state and cancellation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-launchbox-parser-'));
  try {
    const first = path.join(root, 'first.xml');
    const second = path.join(root, 'second.xml');
    await writeFile(first, `<LaunchBox>${sample('First')}${sample('First next')}</LaunchBox>`);
    await writeFile(second, `<LaunchBox>${sample('Second')}${sample('Second next')}</LaunchBox>`);
    const controller = new AbortController();
    const firstStream = new LaunchBoxParser().read(first, controller.signal);
    const secondStream = new LaunchBoxParser().read(second, new AbortController().signal);
    try {
      const [firstGame, secondGame] = await Promise.all([firstStream.next(), secondStream.next()]);
      assert.equal(firstGame.done, false);
      assert.equal(secondGame.done, false);
      assert.equal(firstGame.value.title, 'First');
      assert.equal(secondGame.value.title, 'Second');
      await firstStream.return(undefined);
      controller.abort();
      const next = await secondStream.next();
      assert.equal(next.done, false);
      assert.equal(next.value.title, 'Second next');
      assert.equal((await secondStream.next()).done, true);
      await assert.rejects(new LaunchBoxParser().read(first, controller.signal).next(), {
        name: 'AbortError'
      });
    } finally {
      await Promise.all([firstStream.return(undefined), secondStream.return(undefined)]);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
