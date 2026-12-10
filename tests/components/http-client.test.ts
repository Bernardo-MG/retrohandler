import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { HttpClient } from '../../src/main/components/http/http-client';
import { ResponseBodyError } from '../../src/main/components/http/response-body-error';

function isOversized(error: unknown): boolean {
  return error instanceof ResponseBodyError && error.reason === 'too-large';
}

test('bounded HTTP reads reject declared and observed oversize content and missing bodies', async () => {
  const client = new HttpClient();
  assert.deepEqual(await client.readBytes(new Response('abc'), 3), Buffer.from('abc'));
  await assert.rejects(
    client.readBytes(new Response('a', { headers: { 'content-length': '4' } }), 3),
    isOversized
  );
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(4));
    },
    cancel() {
      cancelled = true;
    }
  });
  await assert.rejects(client.readBytes(new Response(body), 3), isOversized);
  assert.equal(cancelled, true);
  await assert.rejects(
    client.readBytes(new Response(null), 3),
    (error: unknown) => error instanceof ResponseBodyError && error.reason === 'missing'
  );
});

test('bounded streaming downloads respect actual limits and exclusive creation', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-http-component-'));
  try {
    const client = new HttpClient();
    const file = path.join(root, 'download');
    assert.equal(await client.download(new Response('abc'), file, { maxBytes: 3 }), 3);
    assert.equal(await readFile(file, 'utf8'), 'abc');
    await assert.rejects(client.download(new Response('def'), file, { maxBytes: 3 }), /EEXIST/);
    assert.equal(await readFile(file, 'utf8'), 'abc');
    await assert.rejects(
      client.download(new Response('long'), path.join(root, 'oversize'), { maxBytes: 3 }),
      isOversized
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('streaming download reports accepted bytes and the advertised total', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-http-progress-'));
  try {
    const client = new HttpClient();
    for (const total of [5, null]) {
      const updates: Array<[number, number | null]> = [];
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(Buffer.from('ab'));
          controller.enqueue(Buffer.from('cde'));
          controller.close();
        }
      });
      const headers = new Headers();
      if (total !== null) {
        headers.set('content-length', String(total));
      }
      const file = path.join(root, `download-${total}`);
      const size = await client.download(new Response(body, { headers }), file, {
        maxBytes: 5,
        onProgress: (processed, expected) => updates.push([processed, expected])
      });
      assert.equal(size, 5);
      assert.equal(await readFile(file, 'utf8'), 'abcde');
      assert.deepEqual(updates, [
        [2, total],
        [5, total]
      ]);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('oversized download chunks are rejected before reporting progress', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rh-http-limit-'));
  try {
    const updates: number[] = [];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(Buffer.from('ab'));
        controller.enqueue(Buffer.from('cde'));
        controller.close();
      }
    });
    await assert.rejects(
      new HttpClient().download(new Response(body), path.join(root, 'download'), {
        maxBytes: 4,
        onProgress: (processed) => updates.push(processed)
      }),
      isOversized
    );
    assert.deepEqual(updates, [2]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('redirect transport follows relative locations and validates every requested URL', async () => {
  const requests: string[] = [];
  const client = new HttpClient(async (url, options) => {
    requests.push(String(url));
    assert.equal(options?.redirect, 'manual');
    return requests.length === 1
      ? new Response(null, { status: 302, headers: { location: '/archive.zip' } })
      : new Response('data');
  });
  const assertUrl = (url: URL) => {
    if (url.origin !== 'https://example.com') {
      throw new Error('Disallowed URL');
    }
  };
  const { response, url, requestHeaders } = await client.getWithRedirects('https://example.com/start', {
    maxRedirects: 1,
    assertUrl
  });
  assert.equal(await response.text(), 'data');
  assert.equal(url, 'https://example.com/archive.zip');
  assert.equal([...requestHeaders].length, 0);
  assert.deepEqual(requests, ['https://example.com/start', 'https://example.com/archive.zip']);
  const unsafe = new HttpClient(
    async () => new Response(null, { status: 302, headers: { location: 'https://other.example/file' } })
  );
  await assert.rejects(
    unsafe.getWithRedirects('https://example.com/start', { maxRedirects: 1, assertUrl }),
    /Disallowed URL/
  );
  const endless = new HttpClient(
    async () => new Response(null, { status: 302, headers: { location: '/again' } })
  );
  await assert.rejects(
    endless.getWithRedirects('https://example.com/start', { maxRedirects: 1, assertUrl }),
    /Too many download redirects/
  );
  const invalid = new HttpClient(async () => new Response(null, { status: 302 }));
  await assert.rejects(
    invalid.getWithRedirects('https://example.com/start', { maxRedirects: 1, assertUrl }),
    /Invalid download redirect/
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    client.getWithRedirects('https://example.com/start', {
      signal: controller.signal,
      maxRedirects: 1,
      assertUrl
    }),
    { name: 'AbortError' }
  );
});

test('redirect transport computes request headers separately for each validated URL', async () => {
  const requests: Array<[string, string | null]> = [];
  const client = new HttpClient(async (url, options) => {
    requests.push([String(url), new Headers(options?.headers).get('if-none-match')]);
    return requests.length === 1
      ? new Response(null, { status: 302, headers: { location: '/archive.zip' } })
      : new Response(null, { status: 304 });
  });
  const { response, url, requestHeaders } = await client.getWithRedirects('https://example.com/start', {
    maxRedirects: 1,
    assertUrl: (url) => assert.equal(url.origin, 'https://example.com'),
    headers: (url) => new Headers(url.pathname === '/archive.zip' ? { 'If-None-Match': '"v1"' } : {})
  });
  assert.equal(response.status, 304);
  assert.equal(url, 'https://example.com/archive.zip');
  assert.equal(requestHeaders.get('if-none-match'), '"v1"');
  assert.deepEqual(requests, [
    ['https://example.com/start', null],
    ['https://example.com/archive.zip', '"v1"']
  ]);
});
