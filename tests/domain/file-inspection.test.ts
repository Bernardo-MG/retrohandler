import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RomFile, validateInspection, type FileInspection } from '../../src/domain/model/rom-file';
import { Fingerprint } from '../../src/domain/model/fingerprint';
import { RomContent } from '../../src/domain/model/rom-content';
import { Game } from '../../src/domain/model/game';

const inspection: FileInspection = {
  bytes: 4,
  modifiedAt: 1,
  status: 'inspected',
  contents: [{ entryPath: null, bytes: 4, fingerprints: [{ algorithm: 'crc32', hash: 'ABCDEF12' }] }]
};

test('inspection normalizes fingerprints and rejects inconsistent raw content', () => {
  assert.equal(validateInspection(inspection).contents[0].fingerprints[0].hash, 'abcdef12');
  assert.throws(() => validateInspection({ ...inspection, bytes: 5 }), /Invalid or duplicate/);
  assert.throws(
    () => validateInspection({ ...inspection, contents: [...inspection.contents, ...inspection.contents] }),
    /Invalid or duplicate/
  );
});

test('successful inspection requires content and failed inspection cannot retain content', () => {
  assert.throws(() => validateInspection({ ...inspection, contents: [] }), /Invalid physical/);
  assert.throws(() => validateInspection({ ...inspection, status: 'error' }), /Invalid physical/);
});

test('game group titles are normalized and must not be empty', () => {
  const game = new Game(1, '  Example  ');
  assert.equal(game.title, 'Example');
  assert.throws(() => game.rename('  '), /Game title must not be empty/);
  assert.equal(game.title, 'Example');
  game.rename('New');
  assert.equal(game.title, 'New');
});

test('registered file changes invalidate inspection and invalid inspections preserve state', () => {
  const file = new RomFile({
    id: 1,
    romId: 'rom',
    relativePath: '',
    filename: 'game.bin',
    bytes: 4,
    modifiedAt: 1,
    inspectionStatus: 'pending'
  });
  file.inspect(inspection);
  assert.equal(file.toData().inspectionStatus, 'inspected');
  assert.equal(file.observe(4, 1), false);
  assert.equal(file.observe(5, 2), true);
  const pending = file.toData();
  assert.equal(pending.inspectionStatus, 'pending');
  assert.throws(() => file.inspect({ ...inspection, bytes: 5 }));
  assert.deepEqual(file.toData(), pending);
});

test('content owns normalized fingerprints without sharing mutable snapshots', () => {
  const digest = new Fingerprint('crc32', 'ABCDEF12');
  assert.equal(digest.hash, 'abcdef12');
  assert.throws(() => new Fingerprint('sha1', 'abcd'));
  const data = { id: 1, fileId: 2, entryPath: 'dir\\game.bin', bytes: 4, fingerprints: [digest] };
  const content = new RomContent(data);
  assert.equal(content.toData().entryPath, 'dir/game.bin');
  content.toData().fingerprints[0].hash = '00000000';
  assert.equal(content.toData().fingerprints[0].hash, 'abcdef12');
  assert.throws(() => new RomContent({ ...data, fingerprints: [digest, digest] }));
});

test('relocation invalidates inspection even when physical properties are unchanged', () => {
  const file = new RomFile({
    id: 1,
    romId: 'rom',
    relativePath: '.',
    filename: 'game.bin',
    bytes: 4,
    modifiedAt: 1,
    inspectionStatus: 'inspected'
  });
  assert.equal(file.relocate('.', 'game.bin', 4, 1, false), false);
  assert.equal(file.toData().inspectionStatus, 'inspected');
  assert.throws(() => file.relocate('.', 'new.bin', -1, 1, true));
  assert.equal(file.toData().filename, 'game.bin');
  assert.equal(file.relocate('.', 'game.bin', 4, 1, true), true);
  assert.equal(file.toData().inspectionStatus, 'pending');
  file.inspect(inspection);
  assert.equal(file.relocate('disc', 'new.bin', 4, 1, false), true);
  assert.equal(file.toData().relativePath, 'disc');
  assert.equal(file.toData().filename, 'new.bin');
  assert.equal(file.toData().inspectionStatus, 'pending');
});

test('persisted successful inspection requires a physical modification timestamp', () => {
  assert.throws(
    () =>
      new RomFile({
        id: 1,
        romId: 'rom',
        relativePath: '.',
        filename: 'game.bin',
        bytes: 4,
        modifiedAt: null,
        inspectionStatus: 'inspected'
      }),
    /Invalid registered physical file/
  );
});
