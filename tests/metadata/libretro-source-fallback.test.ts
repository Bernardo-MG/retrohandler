import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpClient } from '../../src/main/components/http/http-client';
import { LibretroCatalogue } from '../../src/main/plugins/implementations/libretro/libretro-catalogue';

const platform = 'Nintendo - Game Boy';
const filename = 'Game (Europe) (Rev 1).png';

test('direct artwork lookup uses one filename on the primary source and its mirror', async () => {
  const requests: string[] = [];
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) => {
      requests.push(String(url));
      return new URL(String(url)).hostname === 'thumbnails.libretro.com'
        ? new Response(null, { status: 404 })
        : new Response('image');
    })
  );
  assert.deepEqual(await catalogue.download(platform, filename, 100), Buffer.from('image'));
  assert.deepEqual(requests, [
    `https://thumbnails.libretro.com/${encodeURIComponent(platform)}/Named_Boxarts/${encodeURIComponent(filename)}`,
    `https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Game_Boy/master/Named_Boxarts/${encodeURIComponent(filename)}`
  ]);
});

test('missing artwork is distinguished from a failed source', async () => {
  const missing = new LibretroCatalogue(new HttpClient(async () => new Response(null, { status: 404 })));
  assert.equal(await missing.download(platform, filename, 100), null);
  const unavailable = new LibretroCatalogue(
    new HttpClient(async (url) => {
      if (new URL(String(url)).hostname === 'thumbnails.libretro.com') {
        return new Response(null, { status: 503 });
      }
      return new Response(null, { status: 404 });
    })
  );
  await assert.rejects(unavailable.download(platform, filename, 100), /primary.*503.*mirror.*404/);
});

test('cancelling a direct artwork request does not retry the mirror', async () => {
  const controller = new AbortController();
  const requests: string[] = [];
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url, options) => {
      requests.push(String(url));
      controller.abort();
      assert.equal(options?.signal?.aborted, true);
      throw new Error('Request aborted');
    })
  );
  await assert.rejects(catalogue.download(platform, filename, 100, 'exact', controller.signal), {
    name: 'AbortError'
  });
  assert.equal(requests.length, 1);
  await assert.rejects(catalogue.download(platform, filename, 100, 'exact', controller.signal), {
    name: 'AbortError'
  });
  assert.equal(requests.length, 1);
});

test('direct artwork lookup stops after a successful primary request', async () => {
  const requests: string[] = [];
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) => {
      requests.push(String(url));
      return new Response('image');
    })
  );
  assert.deepEqual(await catalogue.download(platform, filename, 100), Buffer.from('image'));
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0]).hostname, 'thumbnails.libretro.com');
});

test('direct artwork lookup retries the mirror after primary HTTP or body failures', async () => {
  const failures = [
    () => new Response(null, { status: 503 }),
    () => new Response(null),
    () => new Response(''),
    () => new Response('oversized response'),
    () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error('Interrupted body'));
          }
        })
      )
  ];
  for (const fail of failures) {
    const requests: string[] = [];
    const catalogue = new LibretroCatalogue(
      new HttpClient(async (url) => {
        const host = new URL(String(url)).hostname;
        requests.push(host);
        return host === 'thumbnails.libretro.com' ? fail() : new Response('image');
      })
    );
    assert.deepEqual(await catalogue.download(platform, filename, 8), Buffer.from('image'));
    assert.deepEqual(requests, ['thumbnails.libretro.com', 'raw.githubusercontent.com']);
  }
});

test('direct artwork lookup reports failures from both endpoints', async () => {
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) => {
      if (new URL(String(url)).hostname === 'thumbnails.libretro.com') {
        throw new Error('Primary connection failed');
      }
      return new Response(null, { status: 502 });
    })
  );
  await assert.rejects(
    catalogue.download(platform, filename, 100),
    /primary:.*connection failed.*mirror:.*502/
  );
});

test('a missing mirror does not hide an invalid primary body during exact lookup', async () => {
  const catalogue = new LibretroCatalogue(
    new HttpClient(async (url) =>
      new URL(String(url)).hostname === 'thumbnails.libretro.com'
        ? new Response('')
        : new Response(null, { status: 404 })
    )
  );
  await assert.rejects(
    catalogue.download(platform, filename, 100),
    /primary: no image data.*mirror: HTTP 404/
  );
  assert.equal(await catalogue.download(platform, filename, 100, 'preview'), null);
});

test('cancellation after receiving a response closes its body without trying the mirror', async () => {
  const controller = new AbortController();
  let requests = 0;
  let cancelled = false;
  const catalogue = new LibretroCatalogue(
    new HttpClient(async () => {
      requests++;
      controller.abort();
      return new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          }
        })
      );
    })
  );
  await assert.rejects(catalogue.download(platform, filename, 100, 'exact', controller.signal), {
    name: 'AbortError'
  });
  assert.equal(requests, 1);
  assert.equal(cancelled, true);
});
