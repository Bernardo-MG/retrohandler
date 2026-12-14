import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { test } from 'node:test';
import { RendererJobs, sendProgress, type JobSender } from '../../src/main/ipc/renderer-jobs';
import {
  parseBulkSelection,
  parseRomSource,
  parseLibraryQuery,
  parseSystemOverride
} from '../../src/main/ipc/library-validation';
import { isAbsoluteDirectoryPath, isJobId } from '../../src/main/ipc/validation';
import { isOneOf, isRecord } from '../../src/contracts/validation';
import { parseCollisionSelections, parseExportOptions } from '../../src/main/ipc/export-validation';
import { validateSettingsPatch } from '../../src/main/settings/settings-validation';
import { defaultSettings } from '../../src/settings/default-settings';
import { validPreferences } from '../../src/renderer/features/export/export-model';

class Sender extends EventEmitter implements JobSender {
  destroyed = false;
  readonly messages: Array<{ channel: string; args: unknown[] }> = [];

  constructor(readonly id: number) {
    super();
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  send(channel: string, ...args: unknown[]): void {
    this.messages.push({ channel, args });
  }

  destroy(): void {
    this.destroyed = true;
    this.emit('destroyed');
  }
}

function registry(shutdown = new AbortController().signal): RendererJobs {
  return new RendererJobs({ busy: 'Job already running.', destroyed: 'Sender unavailable.' }, shutdown);
}

function waitForCancellation(signal: AbortSignal): Promise<void> {
  return new Promise((_resolve, reject) => {
    function abort(): void {
      reject(Object.assign(new Error('Cancelled.'), { name: 'AbortError' }));
    }
    if (signal.aborted) {
      abort();
    } else {
      signal.addEventListener('abort', abort, { once: true });
    }
  });
}

test('renderer jobs reject overlap and cancellation belongs to the sender and job ID', async () => {
  const jobs = registry();
  const first = new Sender(1);
  const second = new Sender(2);
  const pending = jobs.run(first, 'scan', waitForCancellation);
  await assert.rejects(
    jobs.run(first, 'other', async () => 1),
    /already running/
  );
  assert.equal(await jobs.run(second, 'scan', async () => 2), 2);
  assert.equal(jobs.cancel(second.id, 'scan'), false);
  assert.equal(jobs.cancel(first.id, 'other'), false);
  assert.equal(jobs.cancel(first.id, 'scan'), true);
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(first.listenerCount('destroyed'), 0);
  assert.equal(jobs.cancel(first.id, 'scan'), false);
  assert.equal(await jobs.run(first, 'scan', async () => 3), 3);
});

test('renderer destruction aborts only its active job and suppresses progress', async () => {
  const jobs = registry();
  const first = new Sender(1);
  const second = new Sender(2);
  const a = jobs.run(first, 'job', waitForCancellation);
  const b = jobs.run(second, 'job', waitForCancellation);
  sendProgress(first, 'progress', { completed: 1 });
  first.destroy();
  await assert.rejects(a, { name: 'AbortError' });
  sendProgress(first, 'progress', { completed: 2 });
  assert.deepEqual(first.messages, [{ channel: 'progress', args: [{ completed: 1 }] }]);
  assert.equal(first.listenerCount('destroyed'), 0);
  assert.equal(jobs.cancel(second.id, 'job'), true);
  await assert.rejects(b, { name: 'AbortError' });
  assert.equal(second.listenerCount('destroyed'), 0);
  await assert.rejects(
    jobs.run(first, 'job', async () => 1),
    /Sender unavailable/
  );
});

test('renderer jobs release ownership after synchronous and asynchronous failure', async () => {
  const jobs = registry();
  const sender = new Sender(1);
  await assert.rejects(
    jobs.run(sender, 'a', () => {
      throw new Error('sync failure');
    }),
    /sync failure/
  );
  assert.equal(sender.listenerCount('destroyed'), 0);
  await assert.rejects(
    jobs.run(sender, 'b', async () => {
      throw new Error('async failure');
    }),
    /async failure/
  );
  assert.equal(sender.listenerCount('destroyed'), 0);
  assert.equal(await jobs.run(sender, 'c', async () => 'ok'), 'ok');
  assert.equal(sender.listenerCount('destroyed'), 0);
});

test('a sender destroyed during subscription cannot start work', async () => {
  class ClosingSender extends Sender {
    override once(event: string, listener: (...args: unknown[]) => void): this {
      super.once(event, listener);
      this.destroy();
      return this;
    }
  }
  const jobs = registry();
  const sender = new ClosingSender(1);
  let started = false;
  await assert.rejects(
    jobs.run(sender, 'a', async () => {
      started = true;
    }),
    { name: 'AbortError' }
  );
  assert.equal(started, false);
  assert.equal(sender.listenerCount('destroyed'), 0);
  assert.equal(jobs.cancel(sender.id, 'a'), false);
});

const filter = { search: '', systemId: null, identification: null };
const query = { ...filter, sort: 'name', descending: false, offset: 0, limit: 20 };

test('library query validation returns the public payload without unrelated properties', () => {
  assert.deepEqual(parseLibraryQuery({ ...query, unused: 123 }), query);
  const valid = { ...query, systemId: 'nes', identification: 'verified', sort: 'bytes', limit: 200 };
  assert.deepEqual(parseLibraryQuery(valid), valid);
  const { identification: _unused, ...queryWithoutIdentification } = query;
  assert.equal(parseLibraryQuery(queryWithoutIdentification).identification, undefined);
});

test('library query validation rejects malformed values instead of coercing them', () => {
  const invalid = [
    null,
    [],
    {},
    { ...query, systemId: 'Nintendo Entertainment System' },
    { ...query, sort: ['name'] },
    { ...query, sort: 'constructor' },
    { ...query, identification: ['verified'] },
    { ...query, descending: 0 },
    { ...query, offset: '0' },
    { ...query, offset: -1 },
    { ...query, offset: Number.MAX_SAFE_INTEGER + 1 },
    { ...query, limit: 0 },
    { ...query, limit: 201 },
    { ...query, limit: 1.5 },
    { ...query, search: 'x'.repeat(257) },
    { ...query, systemId: undefined }
  ];
  for (const value of invalid) {
    assert.throws(() => parseLibraryQuery(value), /Invalid library query/);
  }
});

test('bulk selection validation checks both discriminated payloads', () => {
  const target = { romId: 'rom' };
  assert.deepEqual(parseBulkSelection({ scope: 'selected', targets: [target] }), {
    scope: 'selected',
    targets: [target]
  });
  assert.deepEqual(parseBulkSelection({ scope: 'filtered', filter }), { scope: 'filtered', filter });
  assert.deepEqual(parseBulkSelection({ scope: 'selected', targets: [] }), {
    scope: 'selected',
    targets: []
  });
  assert.deepEqual(parseBulkSelection({ scope: 'selected', targets: [{ ...target, unused: 1 }] }), {
    scope: 'selected',
    targets: [target]
  });
  assert.throws(() => parseBulkSelection({ scope: 'selected', targets: Array(1) }), /Invalid bulk selection/);
  assert.throws(
    () => parseBulkSelection({ scope: 'selected', targets: Array(5001).fill(target) }),
    /Too many selected ROMs/
  );
  for (const value of [
    null,
    { scope: 'selected' },
    { scope: 'selected', targets: [null] },
    { scope: 'selected', targets: [{ ...target, romId: '' }] },
    { scope: 'selected', targets: [{ ...target, romId: 2 }] },
    { scope: 'selected', targets: [{ romId: 'x'.repeat(129) }] },
    { scope: 'selected', targets: [{ romId: 'rom\0id' }] },
    { scope: 'filtered', filter: { ...filter, identification: 'bogus' } },
    { scope: ['filtered'], filter }
  ]) {
    assert.throws(() => parseBulkSelection(value), /Invalid bulk selection/);
  }
});

test('common IPC validators reject unsafe paths and invalid job IDs', () => {
  const root = path.resolve('roms');
  assert.equal(isAbsoluteDirectoryPath(root), true);
  assert.equal(isAbsoluteDirectoryPath(`${root}\0bad`), false);
  assert.equal(isAbsoluteDirectoryPath('relative'), false);
  assert.equal(isAbsoluteDirectoryPath(root + 'x'.repeat(4096)), false);
  assert.equal(isJobId('Scan_1-2'), true);
  assert.equal(isJobId(''), false);
  assert.equal(isJobId('x'.repeat(81)), false);
  assert.equal(isJobId('with spaces'), false);
  assert.equal(isRecord([]), false);
  assert.equal(isOneOf(['name'], ['name']), false);
  assert.equal(parseSystemOverride(null), null);
  assert.equal(parseSystemOverride('nes'), 'nes');
  assert.throws(() => parseSystemOverride(' '), /Invalid system/);
  assert.throws(() => parseSystemOverride('Nintendo Entertainment System'), /Invalid system/);
  assert.throws(() => parseSystemOverride('NES\n'), /Invalid system/);
  assert.equal(parseRomSource(root), root);
  assert.throws(() => parseRomSource(123), /Invalid ROM source/);
});

test('export request validation shares safe path checks and returns only approved fields', () => {
  const destination = path.resolve('export');
  const systemId = 'nes';
  const input = { destination, systemId, includeArtwork: true, overrides: { nes: 'nes' } };
  const result = parseExportOptions({ ...input, ignored: true });
  assert.equal(result.destination, destination);
  assert.equal(result.systemId, systemId);
  assert.equal(result.includeArtwork, true);
  assert.equal(Object.getPrototypeOf(result.overrides), null);
  assert.deepEqual({ ...result.overrides }, input.overrides);
  assert.equal(parseExportOptions({ ...input, systemId: null }).systemId, null);
  assert.equal(parseExportOptions({ ...input, overrides: { nes: 'nul' } }).overrides.nes, 'nul');
  for (const value of [
    null,
    [],
    { ...input, destination: 'relative' },
    { ...input, destination: `${destination}\0bad` },
    { ...input, systemId: '/roms' },
    { ...input, systemId: `${destination}\0bad` },
    { ...input, systemId: 'a'.repeat(4097) },
    { ...input, includeArtwork: 1 },
    { ...input, includeArtwork: 'yes' },
    { ...input, overrides: null },
    { ...input, overrides: [] },
    { ...input, overrides: 'invalid' }
  ]) {
    assert.throws(() => parseExportOptions(value), /Invalid export/);
  }
});

test('export request validation rejects prototype keys and invalid transport mapping values', () => {
  const input = { systemId: null, destination: path.resolve('export'), includeArtwork: false };
  for (const overrides of [
    JSON.parse('{"__proto__":"nes"}'),
    { constructor: 'nes' },
    { prototype: 'nes' },
    { 'Nintendo Entertainment System': 'nes' },
    { nes: '' },
    { nes: 'a'.repeat(257) },
    { nes: 'bad\0value' },
    { nes: 'bad\nvalue' },
    { nes: 'bad\u007fvalue' },
    Object.fromEntries(Array.from({ length: 1001 }, (_, index) => [`system-${index}`, 'value'])),
    { nes: 1 },
    { ['x'.repeat(257)]: 'nes' }
  ]) {
    assert.throws(() => parseExportOptions({ ...input, overrides }), /Invalid system mapping/);
  }
});

test('export collision selections accept explicit ROM IDs and reject invalid selections', () => {
  const selection = { 'roms/nes/game.zip': 'rom-id' };
  assert.deepEqual({ ...parseCollisionSelections(selection) }, selection);
  for (const collisionSelections of [
    null,
    [],
    JSON.parse('{"__proto__":"rom-id"}'),
    { constructor: 'rom-id' },
    { 'roms/nes/game.zip': '' },
    { 'roms/nes/game.zip': 1 },
    { 'roms/nes/game.zip': 'x'.repeat(257) },
    { '': 'rom-id' }
  ]) {
    assert.throws(() => parseCollisionSelections(collisionSelections), /Invalid export collision selections/);
  }
});

test('export mappings have consistent transport limits in preferences, settings and export requests', () => {
  const destination = path.resolve('export');
  const input = { ...defaultSettings().export, destination };
  for (const valid of [
    { nes: 'NES / Arcade', 'custom-system': 'a'.repeat(256), snes: '../relative' },
    Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`system-${index}`, 'value']))
  ]) {
    assert.deepEqual(validPreferences({ ...input, overrides: valid })?.overrides, valid);
    assert.deepEqual(
      validateSettingsPatch({ export: { ...input, overrides: valid } }).export?.overrides,
      valid
    );
    assert.deepEqual(
      { ...parseExportOptions({ ...input, systemId: null, overrides: valid }).overrides },
      valid
    );
  }
  const invalidMappings: Record<string, string>[] = [
    { constructor: 'nes' },
    { prototype: 'nes' },
    { ['__proto__']: 'nes' },
    { 'invalid system': 'nes' },
    { nes: 'a'.repeat(257) },
    { nes: 'bad\0value' },
    { nes: 'bad\nvalue' },
    { nes: 'bad\u0085value' },
    Object.fromEntries(Array.from({ length: 1001 }, (_, index) => [`system-${index}`, 'value']))
  ];
  for (const overrides of invalidMappings) {
    assert.equal(validPreferences({ ...input, overrides }), null);
    assert.throws(
      () => validateSettingsPatch({ export: { ...input, overrides } }),
      /Invalid application settings/
    );
    assert.throws(
      () => parseExportOptions({ ...input, systemId: null, overrides }),
      /Invalid system mapping/
    );
  }
  // The renderer may omit an unfinished mapping; external input boundaries still reject it.
  const incomplete = { nes: '' };
  assert.deepEqual(validPreferences({ ...input, overrides: incomplete })?.overrides, {});
  assert.throws(
    () => validateSettingsPatch({ export: { ...input, overrides: incomplete } }),
    /Invalid application settings/
  );
  assert.throws(
    () => parseExportOptions({ ...input, systemId: null, overrides: incomplete }),
    /Invalid system mapping/
  );
});

test('library identification and sort values are accepted consistently in queries and preferences', () => {
  const library = defaultSettings().library;
  for (const identification of [
    null,
    'pending',
    'verified',
    'probable',
    'ambiguous',
    'unknown',
    'unsupported',
    'error'
  ]) {
    const request = { ...query, identification };
    assert.equal(parseLibraryQuery(request).identification, identification);
    assert.equal(
      validateSettingsPatch({ library: { ...library, identification } }).library?.identification,
      identification
    );
  }
  for (const sort of ['name', 'system', 'bytes']) {
    assert.equal(parseLibraryQuery({ ...query, sort }).sort, sort);
    assert.equal(validateSettingsPatch({ library: { ...library, sort } }).library?.sort, sort);
  }
  for (const identification of ['', 'constructor', 'VERIFIED', false]) {
    assert.throws(() => parseLibraryQuery({ ...query, identification }), /Invalid library query/);
    assert.throws(
      () => validateSettingsPatch({ library: { ...library, identification } }),
      /Invalid application settings/
    );
  }
});

test('application shutdown cancels all renderer jobs and rejects new jobs', async () => {
  const shutdown = new AbortController();
  const jobs = registry(shutdown.signal);
  const first = new Sender(1);
  const second = new Sender(2);
  const a = jobs.run(first, 'first', waitForCancellation);
  const b = jobs.run(second, 'second', waitForCancellation);
  shutdown.abort();
  await Promise.all([assert.rejects(a, { name: 'AbortError' }), assert.rejects(b, { name: 'AbortError' })]);
  assert.equal(first.listenerCount('destroyed'), 0);
  assert.equal(second.listenerCount('destroyed'), 0);
  await assert.rejects(
    jobs.run(first, 'new', async () => 1),
    { name: 'AbortError' }
  );
});
