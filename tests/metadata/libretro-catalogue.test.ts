import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LibretroCatalogue } from '../../src/main/plugins/implementations/libretro/libretro-catalogue';
import { HttpClient } from '../../src/main/components/http/http-client';

test('Libretro decodes safe filenames from HTML catalogue listings', async () => {
  const catalogue = new LibretroCatalogue(
    new HttpClient(
      async () => new Response('<a href="Alien%203%20%28Europe%29.png">art</a><a href="../bad.png">bad</a>')
    )
  );
  assert.deepEqual(await catalogue.filenames('Nintendo - Game Boy'), ['Alien 3 (Europe).png']);
});

test('Libretro boxart collection deduplicates names and rejects unsafe or oversized entries', async () => {
  const lines = [
    'Game%20Name.png',
    'Game Name.png',
    'folder%2Fbad.png',
    '%ZZ.png',
    'After.png',
    'x'.repeat(221) + '.png',
    'Game.jpg'
  ];
  const catalogue = new LibretroCatalogue(new HttpClient(async () => new Response(lines.join('\n'))));
  assert.deepEqual(await catalogue.filenames('Nintendo - Game Boy'), ['Game Name.png', 'After.png']);
});

test('Libretro bounds the number of unique filenames in a catalogue', async () => {
  const names = Array.from({ length: 80001 }, (_, index) => `${index}.png`);
  const catalogue = new LibretroCatalogue(new HttpClient(async () => new Response(names.join('\n'))));
  const bounded = await catalogue.filenames('Nintendo - Game Boy');
  assert.equal(bounded.length, 80000);
  assert.equal(bounded.at(-1), '79999.png');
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
            tree: [
              ...['Game.png', 'Game.png', 'Game.PNG', '../bad.png', 'folder\\bad.png', 'Game%20Name.png'].map(
                (name) => ({ path: name, type: 'blob' })
              ),
              { path: 'Directory.png', type: 'tree' },
              null
            ]
          })
        );
      }
      return new Response(null, { status: 404 });
    })
  );
  assert.deepEqual(await catalogue.filenames('Nintendo - Game Boy'), ['Game.png', 'Game.PNG']);
  assert.equal(requests.length, 4);
  assert.ok(requests[0].endsWith('/Named_Boxarts/.index'));
  assert.ok(requests[1].endsWith('/Named_Boxarts/'));
  assert.ok(requests[2].startsWith('https://api.github.com/repos/libretro-thumbnails/'));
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
  const unavailable = new LibretroCatalogue(new HttpClient(async () => new Response(null, { status: 503 })));
  await assert.rejects(unavailable.download(platform, filename, 4), /primary:.*HTTP 503.*mirror:.*HTTP 503/);
  await assert.rejects(
    unavailable.download(platform, filename, 4, 'preview'),
    /primary:.*HTTP 503.*mirror:.*HTTP 503/
  );
});

test('Libretro reads directory listings when the index is unavailable', async () => {
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) =>
      String(url).endsWith('/.index')
        ? new Response(null, { status: 404 })
        : new Response('<a href="Game%20Name.png">Game</a>')
    )
  );
  assert.deepEqual(await catalogue.filenames('Nintendo - Game Boy'), ['Game Name.png']);
});

test('Libretro reports catalogue outages and loads catalogues after recovery', async () => {
  let available = false;
  const catalogue = new LibretroCatalogue(
    new HttpClient(async () => (available ? new Response('Game.png\n') : new Response(null, { status: 404 })))
  );
  await assert.rejects(catalogue.filenames('Nintendo - Game Boy'), /catalogue unavailable.*GitHub/);
  available = true;
  assert.deepEqual(await catalogue.filenames('Nintendo - Game Boy'), ['Game.png']);
});

test('Libretro evicts least recently used platforms and refreshes expired entries', async () => {
  let now = 0;
  let requests = 0;
  const catalogue = new LibretroCatalogue(
    new HttpClient(async () => {
      requests++;
      return new Response('Game.png');
    }),
    () => now
  );
  for (let index = 0; index < 8; index++) {
    await catalogue.filenames(`Platform ${index}`);
  }
  await catalogue.filenames('Platform 0');
  await catalogue.filenames('Platform 8');
  await catalogue.filenames('Platform 0');
  assert.equal(requests, 9);
  await catalogue.filenames('Platform 1');
  assert.equal(requests, 10);
  now += 60 * 60 * 1000;
  await catalogue.filenames('Platform 0');
  assert.equal(requests, 11);
});

test('Libretro shares pending requests, bounds concurrency and releases failed loads', async () => {
  let requests = 0;
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  let fail = true;
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) => {
      requests++;
      await blocked;
      if (fail && String(url).includes('Failed')) {
        return new Response(null, { status: 404 });
      }
      return new Response('Game.png');
    })
  );
  const first = catalogue.filenames('First');
  const duplicate = catalogue.filenames('First');
  const second = catalogue.filenames('Second');
  const third = catalogue.filenames('Third');
  const failed = catalogue.filenames('Failed');
  const rejection = assert.rejects(failed, /catalogue unavailable/);
  assert.equal(requests, 4);
  await assert.rejects(catalogue.filenames('Fifth'), /Too many/);
  release();
  const results = await Promise.all([first, duplicate, second, third]);
  assert.equal(results[0], results[1]);
  await rejection;
  fail = false;
  assert.deepEqual(await catalogue.filenames('Failed'), ['Game.png']);
  assert.deepEqual(await catalogue.filenames('Fifth'), ['Game.png']);
});

test('Libretro tries the next catalogue endpoint when the first contains no valid names', async () => {
  const requests: string[] = [];
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) => {
      const address = String(url);
      requests.push(address);
      return new Response(
        address.endsWith('/.index') ? '../invalid.png\n%ZZ.png' : '<a href="Game%20Name.png">Game</a>'
      );
    })
  );
  assert.deepEqual(await catalogue.filenames('Nintendo - Game Boy'), ['Game Name.png']);
  assert.equal(requests.length, 2);
  assert.ok(requests[0].endsWith('/.index'));
  assert.ok(requests[1].endsWith('/Named_Boxarts/'));
});
