import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { Libretro } from '../../src/main/plugins/implementations/libretro/libretro';
import { LibretroTitleMatcher } from '../../src/main/plugins/implementations/libretro/libretro-title-matcher';
import { LibretroCatalogue } from '../../src/main/plugins/implementations/libretro/libretro-catalogue';
import { HttpClient } from '../../src/main/components/http/http-client';
import { SystemCatalogue } from '../../src/main/systems';
import { createTestImageCache } from '../helpers/image-cache';

function createProvider(root: string, request: typeof fetch): Libretro {
  return new Libretro(createTestImageCache(root), new HttpClient(request));
}

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO8FZgAAAABJRU5ErkJggg==',
  'base64'
);

test('Libretro cover is platform-restricted, cached, and returns null on 404', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-'));
  try {
    const urls: string[] = [];
    const mocked: typeof fetch = async (url) => {
      urls.push(String(url));
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    };
    const id = await createProvider(dir, mocked).findCover({
      system: 'Nintendo Entertainment System',
      names: ['A & B (USA).zip']
    });
    assert.match(id ?? '', /^[a-f0-9]{64}\.png$/);
    assert.ok(
      urls[0].startsWith(
        'https://thumbnails.libretro.com/Nintendo%20-%20Nintendo%20Entertainment%20System/Named_Boxarts/'
      )
    );
    assert.ok(urls[0].includes('A%20_%20B'));
    assert.equal((await createTestImageCache(dir).read(id!)).mime, 'image/png');
    await assert.rejects(
      createProvider(dir, mocked).findCover({ system: 'Unmapped System', names: ['Game'] }),
      /No Libretro/
    );
    const missing = await createProvider(dir, async () => new Response(null, { status: 404 })).findCover({
      system: 'Super Nintendo',
      names: ['Missing']
    });
    assert.equal(missing, null);
    await assert.rejects(
      createProvider(dir, async () => new Response('not an image')).findCover({
        system: 'Super Nintendo',
        names: ['Bad']
      }),
      /supported image/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Libretro accepts catalogue IDs, names and platform mappings and preserves exact regional game matches', async () => {
  assert.equal(Libretro.resolvePlatform('SNES'), 'Nintendo - Super Nintendo Entertainment System');
  assert.equal(Libretro.resolvePlatform('nes'), 'Nintendo - Nintendo Entertainment System');
  assert.equal(
    Libretro.resolvePlatform('Nintendo - Super Nintendo Entertainment System'),
    'Nintendo - Super Nintendo Entertainment System'
  );
  assert.equal(Libretro.resolvePlatform('Mega Drive / Genesis'), 'Sega - Mega Drive - Genesis');
  assert.equal(Libretro.resolvePlatform('Needs identification'), null);
  const candidates = new LibretroTitleMatcher().candidates(['Alien 3 (Europe).zip', 'Alien 3']);
  assert.equal(candidates[0], 'Alien 3 (Europe)');
  assert.ok(candidates.includes('Alien 3 (USA, Europe)'));
  assert.ok(candidates.includes('Alien 3 (USA)'));
  assert.ok(candidates.length <= 24);
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-alias-'));
  try {
    const requested: string[] = [];
    const request: typeof fetch = async (url) => {
      requested.push(String(url));
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    };
    const cover = await createProvider(root, request).findCover({
      system: 'SNES',
      names: ['Alien 3 (Europe).zip']
    });
    assert.ok(cover);
    assert.match(requested[0], /Nintendo%20-%20Super%20Nintendo%20Entertainment%20System/);
    assert.match(requested[0], /Alien%203%20\(Europe\)\.png/);
    assert.equal(requested.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Libretro finds region-qualified filename variants when the exact title is unavailable', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-regions-'));
  try {
    const urls: string[] = [];
    const request: typeof fetch = async (url) => {
      const value = String(url);
      urls.push(value);
      return value.includes('Alien%203%20(USA%2C%20Europe).png')
        ? new Response(png, { status: 200, headers: { 'content-type': 'image/png' } })
        : new Response(null, { status: 404 });
    };
    const found = await createProvider(root, request).findCover({
      system: 'Game Boy',
      names: ['Alien 3 (Europe).zip']
    });
    assert.ok(found);
    assert.ok(urls[0].includes('Alien%203%20(Europe).png'));
    assert.ok(urls.some((url) => url.includes('Alien%203%20(USA%2C%20Europe).png')));
    assert.ok(urls.length <= 24);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Libretro catalogue matches alternate title tags and excludes unrelated games', () => {
  const files = LibretroCatalogue.parseBoxartIndex(
    'Alien 3 (1993)(LJN)(EU).png\nAlien 3 (USA).png\nAlien 2 (USA).png\nAlien 3D (USA).png\n'
  );
  assert.deepEqual(new LibretroTitleMatcher().match(files, 'Alien 3', 'europe'), [
    'Alien 3 (1993)(LJN)(EU).png',
    'Alien 3 (USA).png'
  ]);
});

test('Libretro search returns cached image previews and skips unavailable catalogue entries', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-search-'));
  try {
    const urls: string[] = [];
    const request: typeof fetch = async (url) => {
      const raw = String(url);
      urls.push(raw);
      if (raw.endsWith('/.index'))
        return new Response('Alien 3 (Europe).png\nAlien 3 (1993)(LJN)(EU).png\nOther game.png\n');
      if (raw.includes('Alien%203%20(Europe)')) return new Response(null, { status: 404 });
      if (raw.includes('Alien%203%20%28Europe%29')) return new Response(null, { status: 404 });
      return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
    };
    const covers = await createProvider(dir, request).searchCovers({
      system: 'NES',
      query: 'Alien 3',
      region: 'europe'
    });
    assert.equal(covers.length, 1);
    assert.equal(covers[0].title, 'Alien 3 (1993)(LJN)(EU)');
    assert.equal((await createTestImageCache(dir).read(covers[0].artworkId)).mime, 'image/png');
    // The primary thumbnail host and official GitHub mirror are both allowed.
    const primary =
      'https://thumbnails.libretro.com/Nintendo%20-%20Nintendo%20Entertainment%20System/Named_Boxarts/';
    const mirror =
      'https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Nintendo_Entertainment_System/master/Named_Boxarts/';
    const missing = encodeURIComponent('Alien 3 (Europe).png');
    const available = encodeURIComponent('Alien 3 (1993)(LJN)(EU).png');
    assert.equal(urls[0], primary + '.index');
    assert.deepEqual(urls.slice(1).sort(), [primary + missing, mirror + missing, primary + available].sort());
    assert.ok(urls.indexOf(primary + missing) < urls.indexOf(mirror + missing));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Libretro cover search skips invalid images but reports cache storage failures', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rh-libretro-cache-'));
  try {
    const query = { system: 'NES', query: 'Game', region: 'usa' as const };
    const catalogue = 'Game (USA).png\n';
    const invalid: typeof fetch = async (url) =>
      String(url).endsWith('/.index') ? new Response(catalogue) : new Response('invalid image');
    assert.deepEqual(await createProvider(dir, invalid).searchCovers(query), []);

    const failure = new Error('Cache write failed.');
    const request: typeof fetch = async (url) =>
      String(url).endsWith('/.index') ? new Response(catalogue) : new Response(png);
    const provider = new Libretro(
      Object.assign(createTestImageCache(dir, 1024), {
        store: async () => {
          throw failure;
        }
      }),
      new HttpClient(request)
    );
    await assert.rejects(provider.searchCovers(query), (error) => error === failure);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('PS2 aliases resolve to PlayStation 2 and inherited object keys are not platform names', () => {
  assert.equal(Libretro.resolvePlatform('ps2'), 'Sony - PlayStation 2');
  assert.equal(Libretro.resolvePlatform('PlayStation 2'), 'Sony - PlayStation 2');
  assert.equal(Libretro.resolvePlatform('constructor'), null);
});

test('Libretro rejects ambiguous mapped platform names but prefers known system IDs', () => {
  const mappings = { nes: 'Shared Platform', snes: 'Shared Platform' };
  assert.equal(Libretro.resolvePlatform('Shared Platform', undefined, mappings), null);
  assert.equal(Libretro.resolvePlatform('nes', undefined, mappings), 'Shared Platform');
});

test('Libretro rejects invalid cover search input before making network requests', async () => {
  const provider = new Libretro(
    Object.assign(createTestImageCache(os.tmpdir(), 1024), {
      store: async () => assert.fail('Unexpected artwork storage')
    }),
    new HttpClient(async () => assert.fail('Unexpected network request'))
  );
  for (const query of ['', '   ', 'a'.repeat(121)]) {
    await assert.rejects(provider.searchCovers({ system: 'NES', query }), /Enter a game title/);
  }
  await assert.rejects(provider.searchCovers({ system: 'Unmapped System', query: 'Game' }), /No Libretro/);
});

test('Libretro search returns at most eight ranked cover previews', async () => {
  const files = Array.from({ length: 12 }, (_, index) => `Game (Edition ${index}).png`);
  const provider = new Libretro(
    Object.assign(createTestImageCache(os.tmpdir(), 1024), { store: async () => 'cover.png' }),
    new HttpClient(async (url) =>
      String(url).endsWith('/.index') ? new Response(files.join('\n')) : new Response(png)
    )
  );
  const results = await provider.searchCovers({ system: 'NES', query: 'Game' });
  assert.equal(results.length, 8);
  assert.equal(new Set(results.map(({ title }) => title)).size, 8);
  assert.ok(results.every(({ artworkId }) => artworkId === 'cover.png'));
  assert.deepEqual(await provider.searchCovers({ system: 'NES', query: 'Unrelated' }), []);
});

test('Libretro uses current platform mappings and ROM extensions without recreating the provider', async () => {
  const system = { id: 'custom', name: 'Custom', manufacturer: null, extensions: ['.custom'] };
  let systems = new SystemCatalogue({ systems: [] });
  let mappings: Readonly<Record<string, string>> = { custom: 'First Platform' };
  const urls: string[] = [];
  const artwork = Object.assign(createTestImageCache(os.tmpdir(), 1024), {
    store: async () => 'cover.png'
  });
  const http = new HttpClient(async (url) => {
    urls.push(String(url));
    return new Response(png);
  });
  const provider = new Libretro(
    artwork,
    http,
    () => systems,
    () => mappings
  );
  const query = { system: 'Custom', names: ['Game.custom'] };

  await assert.rejects(provider.findCover(query), /No Libretro/);
  assert.deepEqual(urls, []);
  systems = new SystemCatalogue({ systems: [system] });
  assert.equal(await provider.findCover(query), 'cover.png');
  mappings = { custom: 'Second Platform' };
  assert.equal(await provider.findCover(query), 'cover.png');
  assert.deepEqual(urls, [
    'https://thumbnails.libretro.com/First%20Platform/Named_Boxarts/Game.png',
    'https://thumbnails.libretro.com/Second%20Platform/Named_Boxarts/Game.png'
  ]);
  mappings = {};
  await assert.rejects(provider.findCover(query), /No Libretro/);
  assert.equal(urls.length, 2);
});
