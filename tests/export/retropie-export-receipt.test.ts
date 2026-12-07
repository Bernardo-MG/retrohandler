import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { LibraryEntry } from '../../src/shared';
import { ExportInputPreparer } from '../../src/main/plugins/export';
import { RetroPieExporter } from '../../src/main/plugins/implementations/retropie/retropie-exporter';

const firstId = `${'a'.repeat(64)}.png`;
const secondId = `${'b'.repeat(64)}.png`;
const body = Buffer.from('cached artwork');

function entry(source: string, filename: string, artworkId: string): LibraryEntry {
  return {
    id: filename,
    source,
    folder: source,
    filename,
    name: filename,
    system: 'Nintendo Entertainment System',
    bytes: 4,
    metadata: {
      romId: filename,
      title: filename,
      description: '',
      released: '',
      developer: '',
      publisher: '',
      genre: '',
      provider: 'manual',
      providerId: null,
      providerSlug: null,
      artworkId
    }
  };
}

async function fixture(
  run: (exporter: RetroPieExporter, source: string, destination: string) => Promise<void>
): Promise<void> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-export-receipt-'));
  try {
    const source = path.join(root, 'source');
    const destination = path.join(root, 'destination');
    await mkdir(source);
    const entries = [entry(source, 'First.zip', firstId), entry(source, 'Second.zip', secondId)];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer({ queryLibrary: () => ({ items: entries, total: entries.length }) }),
      { maxImageBytes: 1024, read: async () => ({ body, mime: 'image/png' }) }
    );
    await run(exporter, source, destination);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('export counts new artwork and gamelists but not reused files', async () =>
  fixture(async (exporter, source, destination) => {
    const options = { source, destination, includeArtwork: true, overrides: {} };
    assert.deepEqual(await exporter.execute(options), { copied: 3, warnings: [], skippedRoms: 0 });
    assert.deepEqual(await exporter.execute(options), { copied: 0, warnings: [], skippedRoms: 0 });
  }));

test('export reports completed artwork writes when a later artwork conflicts', async () =>
  fixture(async (exporter, source, destination) => {
    const system = path.join(destination, 'roms', 'nes');
    const images = path.join(system, 'images');
    await mkdir(images, { recursive: true });
    await writeFile(path.join(images, secondId), 'conflicting artwork');
    await assert.rejects(
      exporter.execute({ source, destination, includeArtwork: true, overrides: {} }),
      /Export stopped after 1 file\(s\) written.*Existing artwork differs/
    );
    assert.deepEqual(await readFile(path.join(images, firstId)), body);
    assert.equal(await readFile(path.join(images, secondId), 'utf8'), 'conflicting artwork');
    await assert.rejects(readFile(path.join(system, 'gamelist.xml')), { code: 'ENOENT' });
  }));
