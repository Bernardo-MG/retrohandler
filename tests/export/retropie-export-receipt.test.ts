import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { romSources } from '../helpers/rom-sources';
import { createTestImageCache } from '../helpers/image-cache';
import { exportConfiguration, retroPieExportService } from '../helpers/export-configuration';
import type { LibraryEntry } from '../../src/shared';
import type { ImageCache } from '../../src/main/components/images';
import { FileDestination } from '../../src/main/components/file-operations/file-destination';
import { RetroPieExporter } from '../../src/main/plugins/implementations/retropie';
import { ExportInputPreparer, type ExportService } from '../../src/main/plugins/export';

const firstId = `${'a'.repeat(64)}.png`;
const secondId = `${'b'.repeat(64)}.png`;
const thirdId = `${'c'.repeat(64)}.png`;
const body = Buffer.from('cached artwork');

function entry(source: string, filename: string, artworkId: string, systemId = 'nes'): LibraryEntry {
  return {
    id: filename,
    source,
    folder: source,
    filename,
    name: filename,
    systemId,
    sourceSystemId: systemId,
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

function createService(
  entries: LibraryEntry[],
  read: ImageCache['read'] = async () => ({ body, mime: 'image/png' })
): ExportService {
  return retroPieExportService(
    new ExportInputPreparer(
      { queryLibrary: () => ({ items: entries, total: entries.length }) },
      romSources()
    ),
    Object.assign(createTestImageCache(path.join(entries[0].source, 'cache'), 1024), { read })
  );
}

async function fixture(
  run: (service: ExportService, source: string, destination: string) => Promise<void>
): Promise<void> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retrohandler-export-receipt-'));
  try {
    const source = path.join(root, 'source');
    const destination = path.join(root, 'destination');
    await mkdir(source);
    const entries = [entry(source, 'First.zip', firstId), entry(source, 'Second.zip', secondId)];
    const service = createService(entries);
    await run(service, source, destination);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('RetroPie exporter accepts a single system without a library or platform resolver', async () =>
  fixture(async (_, source, destination) => {
    const artwork = createTestImageCache(path.join(source, 'cache'), 1024);
    artwork.read = async () => assert.fail('Artwork is disabled');
    const exporter = new RetroPieExporter(artwork);
    const receipt = await exporter.export({
      destination: new FileDestination(destination),
      systemId: 'custom',
      entries: [entry(source, 'Game.zip', firstId)],
      includeArtwork: false
    });
    assert.deepEqual(receipt, { copied: 1, warnings: [] });
    assert.deepEqual(await readdir(path.join(destination, 'roms')), ['custom']);
    assert.match(
      await readFile(path.join(destination, 'roms', 'custom', 'gamelist.xml'), 'utf8'),
      /Game\.zip/
    );
    assert.deepEqual(await readdir(source), []);
  }));

test('RetroPie stages each requested artwork once and references only available artwork', async () =>
  fixture(async (_, source, destination) => {
    const reads: string[] = [];
    const artwork = createTestImageCache(path.join(source, 'cache'), 1024);
    artwork.read = async (id) => {
      reads.push(id);
      if (id === secondId) {
        throw new Error('Missing artwork');
      }
      return { body, mime: 'image/png' };
    };
    const exporter = new RetroPieExporter(artwork);
    const entries = [
      entry(source, 'First.zip', firstId),
      entry(source, 'Second.zip', firstId),
      entry(source, 'Third.zip', secondId),
      entry(source, 'Fourth.zip', secondId)
    ];
    const receipt = await exporter.export({
      destination: new FileDestination(destination),
      systemId: 'nes',
      entries,
      includeArtwork: true
    });
    assert.deepEqual(reads, [firstId, secondId]);
    assert.deepEqual(receipt, { copied: 2, warnings: [`Cached artwork unavailable: ${secondId}`] });
    const system = path.join(destination, 'roms', 'nes');
    assert.deepEqual(await readdir(path.join(system, 'images')), [firstId]);
    const xml = await readFile(path.join(system, 'gamelist.xml'), 'utf8');
    assert.deepEqual(
      Array.from(xml.matchAll(/<image>(.*?)<\/image>/g), (match) => match[1]),
      [`./images/${firstId}`, `./images/${firstId}`]
    );
    for (const game of entries) {
      assert.ok(xml.includes(`<path>./${game.filename}</path>`));
    }
  }));

test('export counts new artwork and gamelists but not reused files', async () =>
  fixture(async (service, _source, destination) => {
    const options = { systemId: 'nes', destination, includeArtwork: true, overrides: {} };
    assert.deepEqual(await exportConfiguration(service, options), {
      copied: 3,
      warnings: [],
      skippedRoms: 0
    });
    assert.deepEqual(await exportConfiguration(service, options), {
      copied: 0,
      warnings: [],
      skippedRoms: 0
    });
  }));

test('a conflicting artwork file prevents all writes for its system', async () =>
  fixture(async (service, _source, destination) => {
    const system = path.join(destination, 'roms', 'nes');
    const images = path.join(system, 'images');
    await mkdir(images, { recursive: true });
    await writeFile(path.join(images, secondId), 'conflicting artwork');
    await assert.rejects(
      exportConfiguration(service, {
        systemId: 'nes',
        destination,
        includeArtwork: true,
        overrides: {}
      }),
      /Existing artwork differs/
    );
    await assert.rejects(readFile(path.join(images, firstId)), { code: 'ENOENT' });
    assert.equal(await readFile(path.join(images, secondId), 'utf8'), 'conflicting artwork');
    await assert.rejects(readFile(path.join(system, 'gamelist.xml')), { code: 'ENOENT' });
  }));

test('output files changed during system preparation prevent every write for that system', async () =>
  fixture(async (_, source, destination) => {
    const system = path.join(destination, 'roms', 'nes');
    const images = path.join(system, 'images');
    const service = createService(
      [entry(source, 'First.zip', firstId), entry(source, 'Second.zip', secondId)],
      async (id) => {
        if (id === secondId) {
          await mkdir(images, { recursive: true });
          await writeFile(path.join(images, firstId), 'new external artwork');
        }
        return { body, mime: 'image/png' };
      }
    );
    const preparation = await service.prepare({
      systemId: 'nes',
      destination,
      includeArtwork: true,
      overrides: {}
    });
    const plan = service.plan(preparation, {});
    await assert.rejects(service.execute(plan), /File changed before export/);
    assert.equal(await readFile(path.join(images, firstId), 'utf8'), 'new external artwork');
    await assert.rejects(readFile(path.join(images, secondId)), { code: 'ENOENT' });
    await assert.rejects(readFile(path.join(system, 'gamelist.xml')), { code: 'ENOENT' });
  }));

test('an artwork directory cannot occupy a selected ROM reference', async () =>
  fixture(async (_, source, destination) => {
    const entries = [entry(source, 'images', firstId), entry(source, 'Game.zip', secondId)];
    const service = createService(entries);
    const preparation = await service.prepare({
      systemId: 'nes',
      destination,
      includeArtwork: true,
      overrides: {}
    });
    assert.throws(() => service.plan(preparation, {}), /Duplicate export destination: roms\/nes\/images/);
    await assert.rejects(readFile(path.join(destination, 'roms', 'nes', 'gamelist.xml')), { code: 'ENOENT' });
  }));

test('export prepares and publishes each destination system before reading the next system artwork', async () =>
  fixture(async (_, source, destination) => {
    const firstSystem = path.join(destination, 'roms', 'nes');
    const secondSystem = path.join(destination, 'roms', 'snes');
    const reads: string[] = [];
    let firstGamelist = '';
    const service = createService(
      [entry(source, 'First.zip', firstId), entry(source, 'Second.zip', secondId, 'snes')],
      async (id) => {
        reads.push(id);
        if (id === secondId) {
          firstGamelist = await readFile(path.join(firstSystem, 'gamelist.xml'), 'utf8');
          assert.deepEqual(await readFile(path.join(firstSystem, 'images', firstId)), body);
        }
        return { body, mime: 'image/png' };
      }
    );
    const preparation = await service.prepare({
      systemId: null,
      destination,
      includeArtwork: true,
      overrides: {}
    });
    const plan = service.plan(preparation, {});
    assert.deepEqual(reads, []);
    await assert.rejects(readdir(destination), { code: 'ENOENT' });
    assert.deepEqual(await service.execute(plan), { copied: 4, warnings: [], skippedRoms: 0 });
    assert.deepEqual(reads, [firstId, secondId]);
    assert.match(firstGamelist, /First\.zip/);
    assert.match(await readFile(path.join(secondSystem, 'gamelist.xml'), 'utf8'), /Second\.zip/);
    assert.deepEqual(await readFile(path.join(secondSystem, 'images', secondId)), body);
  }));

test('a later system failure reports completed files and backups and leaves subsequent systems untouched', async () =>
  fixture(async (_, source, destination) => {
    const firstSystem = path.join(destination, 'roms', 'nes');
    const secondImages = path.join(destination, 'roms', 'snes', 'images');
    await mkdir(firstSystem, { recursive: true });
    await mkdir(secondImages, { recursive: true });
    const originalXml = '<gameList><game><path>./First.zip</path><name>Old name</name></game></gameList>';
    await writeFile(path.join(firstSystem, 'gamelist.xml'), originalXml);
    await writeFile(path.join(secondImages, secondId), 'conflicting artwork');
    const service = createService([
      entry(source, 'First.zip', firstId),
      entry(source, 'Second.zip', secondId, 'snes'),
      entry(source, 'Third.zip', thirdId, 'gb')
    ]);
    const options = { systemId: null, destination, includeArtwork: true, overrides: {} };
    await assert.rejects(exportConfiguration(service, options), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /Export stopped after 2 file\(s\) written and 1 system\(s\) completed/);
      assert.match(error.message, /Failed system: snes/);
      assert.match(error.message, /Backups: roms\/nes\/gamelist\.xml\.retrohandler-[^ ]+\.bak/);
      assert.match(error.message, /Existing artwork differs/);
      return true;
    });
    assert.match(await readFile(path.join(firstSystem, 'gamelist.xml'), 'utf8'), /<name>First\.zip<\/name>/);
    assert.deepEqual(await readFile(path.join(firstSystem, 'images', firstId)), body);
    const backups = (await readdir(firstSystem)).filter((file) => file.endsWith('.bak'));
    assert.equal(backups.length, 1);
    assert.equal(await readFile(path.join(firstSystem, backups[0]), 'utf8'), originalXml);
    assert.equal(await readFile(path.join(secondImages, secondId), 'utf8'), 'conflicting artwork');
    await assert.rejects(readFile(path.join(destination, 'roms', 'snes', 'gamelist.xml')), {
      code: 'ENOENT'
    });
    await assert.rejects(readdir(path.join(destination, 'roms', 'gb')), { code: 'ENOENT' });

    // A completed system counts even when all of its files are already up to date.
    await assert.rejects(
      exportConfiguration(service, options),
      /Export stopped after 0 file\(s\) written and 1 system\(s\) completed.*Backups: none/
    );
  }));
