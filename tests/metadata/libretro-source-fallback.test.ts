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
