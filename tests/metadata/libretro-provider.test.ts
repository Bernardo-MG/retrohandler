import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test } from 'node:test';
import { LibretroProvider } from '../../src/main/plugins/implementations/libretro/libretro-provider';
import { LibretroTitleMatcher } from '../../src/main/plugins/implementations/libretro/libretro-title-matcher';
import { LibretroPlatformResolver } from '../../src/main/plugins/implementations/libretro/libretro-platform-resolver';
import { LibretroCatalogue } from '../../src/main/plugins/implementations/libretro/libretro-catalogue';
import { HttpClient } from '../../src/main/components/http/http-client';
import { createTestImageCache } from '../helpers/image-cache';

function createProvider(root: string, request: typeof fetch): LibretroProvider {
  return new LibretroProvider(createTestImageCache(root), new LibretroCatalogue(new HttpClient(request)));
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
    assert.equal(new LibretroTitleMatcher().candidates(['Game (USA).zip'])[0], 'Game (USA)');
    assert.ok(new LibretroTitleMatcher().candidates(['Game (USA).zip']).includes('Game'));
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
  assert.equal(LibretroPlatformResolver.resolve('SNES'), 'Nintendo - Super Nintendo Entertainment System');
  assert.equal(LibretroPlatformResolver.resolve('nes'), 'Nintendo - Nintendo Entertainment System');
  assert.equal(
    LibretroPlatformResolver.resolve('Nintendo - Super Nintendo Entertainment System'),
    'Nintendo - Super Nintendo Entertainment System'
  );
  assert.equal(LibretroPlatformResolver.resolve('Mega Drive / Genesis'), 'Sega - Mega Drive - Genesis');
  assert.equal(LibretroPlatformResolver.resolve('Needs identification'), null);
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

test('Libretro retries region-qualified filename variants after exact 404', async () => {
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

// Patch 008.5: catalogue-based manual cover choice, without inventing filenames.
test('Libretro catalogue finds alternate Alien 3 NES naming and ignores unrelated sequels', async () => {
  const files = LibretroCatalogue.parseBoxartIndex(
    'Alien 3 (1993)(LJN)(EU).png\nAlien 3 (USA).png\nAlien 2 (USA).png\nAlien 3D (USA).png\n'
  );
  assert.deepEqual(new LibretroTitleMatcher().match(files, { title: 'Alien 3', region: 'europe' }), [
    'Alien 3 (1993)(LJN)(EU).png',
    'Alien 3 (USA).png'
  ]);
  assert.deepEqual(
    LibretroCatalogue.parseBoxartIndex(
      '<a href="Alien%203%20%28Europe%29.png">art</a><a href="../bad.png">bad</a>'
    ),
    ['Alien 3 (Europe).png']
  );
});

test('Libretro boxart collection deduplicates names and rejects unsafe or oversized entries', () => {
  const raw = ['Game.png', 'Game.png', 'Game.PNG', '../bad.png', 'folder\\bad.png', 'Game%20Name.png'];
  assert.deepEqual(LibretroCatalogue.collectBoxartNames(raw), ['Game.png', 'Game.PNG']);
  assert.deepEqual(
    LibretroCatalogue.collectBoxartNames(
      ['Game%20Name.png', 'Game Name.png', 'folder%2Fbad.png', '%ZZ.png'],
      true
    ),
    ['Game Name.png']
  );
  assert.deepEqual(LibretroCatalogue.collectBoxartNames(['x'.repeat(221) + '.png', 'Game.jpg']), []);
  function* names(): Generator<string> {
    for (let index = 0; index < 80001; index++) {
      yield `${index}.png`;
    }
  }
  const bounded = LibretroCatalogue.collectBoxartNames(names());
  assert.equal(bounded.length, 80000);
  assert.equal(bounded.at(-1), '79999.png');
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
    const provider = new LibretroProvider(
      {
        maxImageBytes: 1024,
        store: async () => {
          throw failure;
        }
      },
      new LibretroCatalogue(new HttpClient(request))
    );
    await assert.rejects(provider.searchCovers(query), (error) => error === failure);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('PS2 aliases resolve to PlayStation 2 and inherited object keys are not platform names', () => {
  assert.equal(LibretroPlatformResolver.resolve('ps2'), 'Sony - PlayStation 2');
  assert.equal(LibretroPlatformResolver.resolve('PlayStation 2'), 'Sony - PlayStation 2');
  assert.equal(LibretroPlatformResolver.resolve('constructor'), null);
});

test('Libretro catalogue instances isolate injected clients and expire after one hour', async () => {
  let firstRequests = 0;
  let secondRequests = 0;
  let now = 0;
  const first = new LibretroCatalogue(
    new HttpClient(async () => {
      firstRequests++;
      return new Response('First Game.png\n');
    }),
    () => now
  );
  const second = new LibretroCatalogue(
    new HttpClient(async () => {
      secondRequests++;
      return new Response('Second Game.png\n');
    }),
    () => now
  );
  const platform = 'Nintendo - Nintendo Entertainment System';
  assert.deepEqual(await first.filenames(platform), ['First Game.png']);
  assert.deepEqual(await second.filenames(platform), ['Second Game.png']);
  assert.deepEqual(await first.filenames(platform), ['First Game.png']);
  assert.equal(firstRequests, 1);
  assert.equal(secondRequests, 1);
  now = 60 * 60 * 1000 - 1;
  assert.deepEqual(await first.filenames(platform), ['First Game.png']);
  assert.equal(firstRequests, 1);
  now++;
  assert.deepEqual(await first.filenames(platform), ['First Game.png']);
  assert.equal(firstRequests, 2);
  assert.equal(secondRequests, 1);
});

test('Libretro uses the official GitHub tree fallback when both index endpoints fail', async () => {
  const requests: string[] = [];
  const sha = 'a'.repeat(40);
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) => {
      const address = String(url);
      requests.push(address);
      if (address.endsWith('/git/trees/master')) {
        return new Response(JSON.stringify({ tree: [{ path: 'Named_Boxarts', type: 'tree', sha }] }));
      }
      if (address.endsWith(`/git/trees/${sha}`)) {
        return new Response(
          JSON.stringify({
            tree: [{ path: 'Game.png', type: 'blob' }, { path: '../bad.png', type: 'blob' }, null]
          })
        );
      }
      return new Response(null, { status: 404 });
    })
  );
  assert.deepEqual(await catalogue.filenames('Nintendo - Game Boy'), ['Game.png']);
  assert.equal(requests.length, 4);
  assert.ok(requests[0].endsWith('/Named_Boxarts/.index'));
  assert.ok(requests[1].endsWith('/Named_Boxarts/'));
  assert.ok(requests[2].startsWith('https://api.github.com/repos/libretro-thumbnails/'));
});

test('Libretro rejects ambiguous mapped platform names but prefers known system IDs', () => {
  const mappings = { nes: 'Shared Platform', snes: 'Shared Platform' };
  assert.equal(LibretroPlatformResolver.resolve('Shared Platform', undefined, mappings), null);
  assert.equal(LibretroPlatformResolver.resolve('nes', undefined, mappings), 'Shared Platform');
});

test('Libretro exact downloads reject invalid bodies while previews skip them', async () => {
  const platform = 'Nintendo - Game Boy';
  const filename = 'Game.png';
  for (const [body, message] of [
    [null, /no image data/],
    ['oversized', /exceeds size limit/]
  ] as const) {
    const catalogue = new LibretroCatalogue(new HttpClient(async () => new Response(body)));
    await assert.rejects(catalogue.download(platform, filename, 4), message);
    assert.equal(await catalogue.download(platform, filename, 4, 'preview'), null);
  }
  const unavailable = new LibretroCatalogue(
    new HttpClient(async () => new Response(null, { status: 503 }))
  );
  await assert.rejects(unavailable.download(platform, filename, 4), /artwork HTTP 503/);
  await assert.rejects(unavailable.download(platform, filename, 4, 'preview'), /image HTTP 503/);
});
