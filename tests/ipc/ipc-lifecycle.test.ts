import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IpcLifecycle } from '../../src/main/ipc/ipc-lifecycle';

test('shutdown rejects new IPC work and drains admitted operations, including failures', async () => {
  const handlers = new Map<string, (event: object, ...args: unknown[]) => unknown>();
  const lifecycle = new IpcLifecycle<object>({
    handle: (channel, listener) => void handlers.set(channel, listener)
  });
  let finish!: () => void;
  const writing = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let writingStarted = false;
  lifecycle.handle('write', async () => {
    writingStarted = true;
    await writing;
    return 'saved';
  });
  lifecycle.handle('cancel', async () => {
    lifecycle.signal.throwIfAborted();
    await new Promise<void>((_resolve, reject) => {
      lifecycle.signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
    });
  });
  async function invoke(channel: string): Promise<unknown> {
    const handler = handlers.get(channel);
    assert.ok(handler);
    return handler({});
  }
  const write = invoke('write');
  const cancel = invoke('cancel');
  const rejected = assert.rejects(cancel, /Cancelled/);
  await Promise.resolve();
  assert.equal(writingStarted, true);
  let stopped = false;
  const stopping = lifecycle.stop().then(() => {
    stopped = true;
  });
  assert.equal(lifecycle.signal.aborted, true);
  await rejected;
  await assert.rejects(invoke('write'), /shutting down/);
  assert.equal(stopped, false);
  finish();
  assert.equal(await write, 'saved');
  await stopping;
  assert.equal(stopped, true);
  await lifecycle.stop();
});
