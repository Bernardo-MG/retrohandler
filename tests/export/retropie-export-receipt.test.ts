import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { exportConfiguration } from '../helpers/export-configuration';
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
    systemId: 'nes', sourceSystemId: 'nes',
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
      new ExportInputPreparer({ queryLibrary: () => ({ items: entries, total: entries.length }) }, { listRomSources: () => [] }),
      { maxImageBytes: 1024, read: async () => ({ body, mime: 'image/png' }) }
    );
    await run(exporter, source, destination);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('export counts new artwork and gamelists but not reused files', async () =>
  fixture(async (exporter, _source, destination) => {
    const options = { systemId: 'nes', destination, includeArtwork: true, overrides: {} };
    assert.deepEqual(await exportConfiguration(exporter, options), {
      copied: 3,
      warnings: [],
      skippedRoms: 0
    });
    assert.deepEqual(await exportConfiguration(exporter, options), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
  }));

test('a conflicting artwork file prevents all export writes', async () =>
  fixture(async (exporter, _source, destination) => {
    const system = path.join(destination, 'roms', 'nes');
    const images = path.join(system, 'images');
    await mkdir(images, { recursive: true });
    await writeFile(path.join(images, secondId), 'conflicting artwork');
    await assert.rejects(
      exportConfiguration(exporter, { systemId: 'nes', destination, includeArtwork: true, overrides: {} }),
      /Existing artwork differs/
    );
    await assert.rejects(readFile(path.join(images, firstId)), { code: 'ENOENT' });
    assert.equal(await readFile(path.join(images, secondId), 'utf8'), 'conflicting artwork');
    await assert.rejects(readFile(path.join(system, 'gamelist.xml')), { code: 'ENOENT' });
  }));

test('output files changed after preparation prevent execution without writing other files', async () =>
  fixture(async (exporter, _source, destination) => {
    const preparation = await exporter.prepare({ systemId: 'nes', destination, includeArtwork: true, overrides: {} });
    const execute = await preparation.resolve({});
    const system = path.join(destination, 'roms', 'nes');
    const images = path.join(system, 'images');
    await mkdir(images, { recursive: true });
    await writeFile(path.join(images, secondId), 'new external artwork');
    await assert.rejects(execute(), /File changed before export/);
    await assert.rejects(readFile(path.join(images, firstId)), { code: 'ENOENT' });
    assert.equal(await readFile(path.join(images, secondId), 'utf8'), 'new external artwork');
    await assert.rejects(readFile(path.join(system, 'gamelist.xml')), { code: 'ENOENT' });
  }));

test('an artwork directory cannot occupy a selected ROM reference', async () =>
  fixture(async (_, source, destination) => {
    const entries = [entry(source, 'images', firstId), entry(source, 'Game.zip', secondId)];
    const exporter = new RetroPieExporter(
      new ExportInputPreparer({ queryLibrary: () => ({ items: entries, total: entries.length }) }, { listRomSources: () => [] }),
      { maxImageBytes: 1024, read: async () => ({ body, mime: 'image/png' }) }
    );
    const preparation = await exporter.prepare({ systemId: 'nes', destination, includeArtwork: true, overrides: {} });
    await assert.rejects(preparation.resolve({}), /Duplicate export destination: roms\/nes\/images/);
    await assert.rejects(readFile(path.join(destination, 'roms', 'nes', 'gamelist.xml')), { code: 'ENOENT' });
  }));
