import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { Libretro } from '../../src/main/plugins/implementations/libretro/libretro';
import { LibretroTitleMatcher } from '../../src/main/plugins/implementations/libretro/libretro-title-matcher';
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
    const id = await createProvider(dir, mocked).getCover({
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
      createProvider(dir, mocked).getCover({ system: 'Unmapped System', names: ['Game'] }),
      /No Libretro/
    );
    const missing = await createProvider(dir, async () => new Response(null, { status: 404 })).getCover({
      system: 'Super Nintendo',
      names: ['Missing']
    });
    assert.equal(missing, null);
    await assert.rejects(
      createProvider(dir, async () => new Response('not an image')).getCover({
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
    const provider = createProvider(root, request);
    const cases = [
      ['SNES', 'Nintendo - Super Nintendo Entertainment System'],
      ['nes', 'Nintendo - Nintendo Entertainment System'],
      ['Nintendo - Super Nintendo Entertainment System', 'Nintendo - Super Nintendo Entertainment System'],
      ['Mega Drive / Genesis', 'Sega - Mega Drive - Genesis']
    ];
    for (const [system, platform] of cases) {
      const cover = await provider.getCover({ system, names: ['Alien 3 (Europe).zip'] });
      assert.ok(cover);
      assert.equal(
        requested.at(-1),
        `https://thumbnails.libretro.com/${encodeURIComponent(platform)}/Named_Boxarts/Alien%203%20(Europe).png`
      );
    }
    await assert.rejects(
      provider.getCover({ system: 'Needs identification', names: ['Game'] }),
      /No Libretro/
    );
    assert.equal(requested.length, cases.length);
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
    const found = await createProvider(root, request).getCover({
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

test('Libretro catalogue matches alternate title tags and excludes unrelated games', async () => {
  const files = 'Alien 3 (1993)(LJN)(EU).png\nAlien 3 (USA).png\nAlien 2 (USA).png\nAlien 3D (USA).png\n';
  const provider = new Libretro(
    Object.assign(createTestImageCache(os.tmpdir(), 1024), { store: async () => 'cover.png' }),
    new HttpClient(async (url) => new Response(String(url).endsWith('/.index') ? files : png))
  );
  const matches = await provider.search({ system: 'NES', query: 'Alien 3', region: 'europe' });
  assert.deepEqual(matches.map(({ title }) => title), ['Alien 3 (1993)(LJN)(EU)', 'Alien 3 (USA)']);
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
    const covers = await createProvider(dir, request).search({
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
    assert.deepEqual(await createProvider(dir, invalid).search(query), []);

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
    await assert.rejects(provider.search(query), (error) => error === failure);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('PS2 aliases resolve to PlayStation 2 and inherited object keys are not platform names', async () => {
  const urls: string[] = [];
  const provider = new Libretro(
    Object.assign(createTestImageCache(os.tmpdir(), 1024), { store: async () => 'cover.png' }),
    new HttpClient(async (url) => {
      urls.push(String(url));
      return new Response(png);
    })
  );
  for (const system of ['ps2', 'PlayStation 2']) {
    assert.equal(await provider.getCover({ system, names: ['Game'] }), 'cover.png');
  }
  await assert.rejects(provider.getCover({ system: 'constructor', names: ['Game'] }), /No Libretro/);
  const expected = 'https://thumbnails.libretro.com/Sony%20-%20PlayStation%202/Named_Boxarts/Game.png';
  assert.deepEqual(urls, [expected, expected]);
});

test('Libretro rejects ambiguous mapped platform names but prefers known system IDs', async () => {
  const mappings = { nes: 'Shared Platform', snes: 'Shared Platform' };
  const urls: string[] = [];
  const provider = new Libretro(
    Object.assign(createTestImageCache(os.tmpdir(), 1024), { store: async () => 'cover.png' }),
    new HttpClient(async (url) => {
      urls.push(String(url));
      return new Response(png);
    }),
    undefined,
    () => mappings
  );
  await assert.rejects(provider.getCover({ system: 'Shared Platform', names: ['Game'] }), /No Libretro/);
  assert.equal(await provider.getCover({ system: 'nes', names: ['Game'] }), 'cover.png');
  assert.deepEqual(urls, ['https://thumbnails.libretro.com/Shared%20Platform/Named_Boxarts/Game.png']);
});

test('Libretro rejects invalid cover search input before making network requests', async () => {
  const provider = new Libretro(
    Object.assign(createTestImageCache(os.tmpdir(), 1024), {
      store: async () => assert.fail('Unexpected artwork storage')
    }),
    new HttpClient(async () => assert.fail('Unexpected network request'))
  );
  for (const query of ['', '   ', 'a'.repeat(121)]) {
    await assert.rejects(provider.search({ system: 'NES', query }), /Enter a game title/);
  }
  await assert.rejects(provider.search({ system: 'Unmapped System', query: 'Game' }), /No Libretro/);
});

test('Libretro search returns at most eight ranked cover previews', async () => {
  const files = Array.from({ length: 12 }, (_, index) => `Game (Edition ${index}).png`);
  const provider = new Libretro(
    Object.assign(createTestImageCache(os.tmpdir(), 1024), { store: async () => 'cover.png' }),
    new HttpClient(async (url) =>
      String(url).endsWith('/.index') ? new Response(files.join('\n')) : new Response(png)
    )
  );
  const results = await provider.search({ system: 'NES', query: 'Game' });
  assert.equal(results.length, 8);
  assert.equal(new Set(results.map(({ title }) => title)).size, 8);
  assert.ok(results.every(({ artworkId }) => artworkId === 'cover.png'));
  assert.deepEqual(await provider.search({ system: 'NES', query: 'Unrelated' }), []);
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

  await assert.rejects(provider.getCover(query), /No Libretro/);
  assert.deepEqual(urls, []);
  systems = new SystemCatalogue({ systems: [system] });
  assert.equal(await provider.getCover(query), 'cover.png');
  mappings = { custom: 'Second Platform' };
  assert.equal(await provider.getCover(query), 'cover.png');
  assert.deepEqual(urls, [
    'https://thumbnails.libretro.com/First%20Platform/Named_Boxarts/Game.png',
    'https://thumbnails.libretro.com/Second%20Platform/Named_Boxarts/Game.png'
  ]);
  mappings = {};
  await assert.rejects(provider.getCover(query), /No Libretro/);
  assert.equal(urls.length, 2);
});
