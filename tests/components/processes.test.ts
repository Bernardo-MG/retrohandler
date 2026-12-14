import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { buffer } from 'node:stream/consumers';
import { test } from 'node:test';
import { ProcessExecution } from '../../src/main/components/processes/process-execution';

function run(script: string, signal?: AbortSignal) {
  return spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'pipe'], signal });
}

test('process output limits bytes, including multibyte text', { timeout: 5000 }, async () => {
  const child = run("process.stdout.write('éé')");
  const output = await new ProcessExecution(child, 5, 3).collect(4);
  assert.deepEqual(output, { code: 0, text: 'éé', exceededLimit: false });

  const oversized = run("process.stdout.write('éé'); setInterval(() => {}, 1000)");
  try {
    const limited = await new ProcessExecution(oversized, 5, 3).collect(3);
    assert.equal(limited.exceededLimit, true);
    assert.equal(limited.text, '');
    assert.equal(oversized.killed, true);
  } finally {
    if (!oversized.killed) {
      oversized.kill();
    }
  }
});

test('process diagnostics retain a bounded tail and summary', async () => {
  const execution = new ProcessExecution(run("process.stderr.write('abcdefgh')"), 5, 3);
  assert.equal((await execution.collect(4)).code, 0);
  assert.equal(execution.summary, 'def');
});

test('streamed output preserves bytes and completes after successful process exit', async () => {
  const execution = new ProcessExecution(run("process.stdout.write('éé')"), 5, 3);
  assert.deepEqual(await buffer(execution.stream('Failed')), Buffer.from('éé'));
});

test('streamed output rejects a nonzero exit even after stdout ends', async () => {
  const child = run("process.stdout.end('partial'); process.stderr.write('abcdefgh'); process.exitCode = 2");
  const execution = new ProcessExecution(child, 5, 3);
  await assert.rejects(buffer(execution.stream('Failed')), /Failed \(2\): def/);
});

test('destroying the output stream terminates a running child', { timeout: 5000 }, async () => {
  const child = run("process.stdout.write('ready'); setInterval(() => {}, 1000)");
  const closed = once(child, 'close');
  const output = new ProcessExecution(child, 5, 3).stream('Failed');
  try {
    await once(output, 'data');
    output.destroy();
    await closed;
    assert.equal(child.killed, true);
  } finally {
    if (!child.killed) {
      child.kill();
    }
  }
});

test('aborting a running child rejects its streamed output', { timeout: 5000 }, async () => {
  const controller = new AbortController();
  const child = run("process.stdout.write('ready'); setInterval(() => {}, 1000)", controller.signal);
  const output = new ProcessExecution(child, 5, 3).stream('Failed');
  try {
    await once(output, 'data');
    const result = assert.rejects(buffer(output), { name: 'AbortError' });
    controller.abort();
    await result;
  } finally {
    controller.abort();
  }
});

test('aborting a running child rejects collected output', { timeout: 5000 }, async () => {
  const controller = new AbortController();
  const child = run("process.stdout.write('ready'); setInterval(() => {}, 1000)", controller.signal);
  const execution = new ProcessExecution(child, 5, 3);
  const result = assert.rejects(execution.collect(32), { name: 'AbortError' });
  try {
    await once(child.stdout, 'data');
    controller.abort();
    await result;
  } finally {
    controller.abort();
  }
});
