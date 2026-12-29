import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { ZipArchiveReader, type ArchiveReader } from '../../src/main/components/archives';
import { QueryExecutor, SqlQueryRegistry } from '../../src/main/components/sqlite';
import type { DatCatalogueDefinition } from '../../src/domain/model/dat-catalogue';
import type { ContentMatch } from '../../src/domain/services/inspection-evidence';
import { SqliteRomRepository } from '../../src/main/database/repositories/rom';
import { SqliteDatCatalogueRepository } from '../../src/main/database/repositories/dat-catalogue';
import { SqliteIdentificationReader } from '../../src/main/database/repositories/identification-reader';
import { IdentificationService, RomContentInspector } from '../../src/main/identification';
import { assignContents } from '../../src/domain/services/content-assignment';
import { DatCatalogueReader } from '../../src/main/identification/dat/dat-catalogue-reader';
import { createArchiveFixture } from '../helpers/archive-fixtures';
import { sqliteTestAdapter } from '../helpers/sqlite-test-adapter';
import { withTestDirectory } from '../helpers/test-directory';

const SHA = 'f7c3bc1d808e04732adf679965ccc34ca7ae3441';
const MD5 = '25f9e794323b453885f5181f1b624d0b';
const CRC = 'cbf43926';
const OTHER_SHA = '0'.repeat(40);
const reader = new DatCatalogueReader();
const sha1 = (data: string | Buffer) => createHash('sha1').update(data).digest('hex');
const dat = (name: string, games: string) =>
  `<datafile><header><name>${name}</name></header>${games}</datafile>`;
const game = (name: string, entries: string) => `<game name="${name}">${entries}</game>`;
const rom = (name: string, hash: string) => `<rom name="${name}" sha1="${hash}"/>`;

async function withLibrary<T>(
  run: (fixture: {
    romRepository: SqliteRomRepository;
    repository: SqliteIdentificationReader;
    catalogues: SqliteDatCatalogueRepository;
    service: IdentificationService;
    executor: QueryExecutor;
  }) => Promise<T> | T,
  archives: ArchiveReader = new ZipArchiveReader({
    maxArchiveBytes: 64 * 1024 * 1024,
    maxEntryBytes: 1024 * 1024
  })
): Promise<T> {
  const registry = new SqlQueryRegistry();
  const database = path.resolve(__dirname, '../../src/main/database');
  registry.load('librarySchema', path.join(database, 'schema/library.sql'));
  registry.load('rom', path.join(database, 'queries/rom.sql'));
  registry.load('identification', path.join(database, 'queries/identification.sql'));
  const handle = sqliteTestAdapter(':memory:');
  try {
    handle.pragma('foreign_keys = ON');
    const executor = new QueryExecutor(handle, registry);
    executor.transaction(() => {
      executor.executeBatch('librarySchema.create');
      executor.setUserVersion(1);
    });
    const romRepository = new SqliteRomRepository(executor);
    const repository = new SqliteIdentificationReader(executor);
    const catalogues = new SqliteDatCatalogueRepository(executor);
    const service = new IdentificationService(
      repository,
      catalogues,
      romRepository,
      new RomContentInspector(archives)
    );
    return await run({ romRepository, repository, catalogues, service, executor });
  } finally {
    handle.close();
  }
}

function register(
  romRepository: SqliteRomRepository,
  root: string,
  entryName: string,
  files = [entryName],
  systemId = 'nes'
): string {
  return romRepository
    .register([
      {
        path: root,
        entryName,
        title: 'User title',
        systemId,
        files: files.map((name) => path.join(root, name))
      }
    ])[0]
    .toData().id;
}

/** Combine single-entry fixtures into one actual ZIP without depending on the production reader. */
function multiZip(entries: readonly [string, string | Buffer][]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const fixture = createArchiveFixture(data, name);
    const end = fixture.subarray(fixture.length - 22);
    const localLength = end.readUInt32LE(16);
    const local = fixture.subarray(0, localLength);
    const directory = Buffer.from(fixture.subarray(localLength, fixture.length - 22));
    directory.writeUInt32LE(offset, 42);
    locals.push(local);
    central.push(directory);
    offset += local.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function chd(version: 4 | 5, hash: string): Buffer {
  const header = Buffer.alloc(version === 4 ? 108 : 124);
  header.write('MComprHD', 0, 'ascii');
  header.writeUInt32BE(header.length, 8);
  header.writeUInt32BE(version, 12);
  header.writeBigUInt64BE(4096n, version === 4 ? 28 : 32);
  header.writeUInt32BE(4096, version === 4 ? 44 : 56);
  if (version === 5) {
    header.writeUInt32BE(512, 60);
    // The raw-data digest is different from the combined data/metadata digest.
    Buffer.from(OTHER_SHA, 'hex').copy(header, 64);
  }
  Buffer.from(hash, 'hex').copy(header, version === 4 ? 48 : 84);
  return Buffer.concat([header, Buffer.from('payload')]);
}

test('DAT reader preserves explicit entries, parents, hashless content and qualified disk fingerprints', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE datafile PUBLIC "-//Logiqx//DTD ROM Management Datafile//EN" "http://www.logiqx.com/Dats/datafile.dtd">
${dat('Catalogue', `<machine name="Clone" cloneof="Parent"><disk name="disc" sha1="${SHA.toUpperCase()}"/><rom name="unknown.bin" status="nodump" crc="00000000"/></machine>${game('Parent', `<rom name="a.bin" sha1="${SHA.toUpperCase()}" crc="${CRC}"/><rom name="b.bin"/>`)}`)}`;
  const parsed = reader.parse(xml);
  assert.equal(parsed.name, 'Catalogue');
  assert.equal(parsed.games[0].parent, 'Parent');
  assert.deepEqual(parsed.games[0].entries, [
    { filename: 'disc', fingerprints: [{ algorithm: 'chd_sha1', hash: SHA }] },
    { filename: 'unknown.bin', fingerprints: [] }
  ]);
  assert.deepEqual(parsed.games[1].entries[0].fingerprints, [
    { algorithm: 'crc32', hash: CRC },
    { algorithm: 'sha1', hash: SHA }
  ]);
  assert.deepEqual(parsed.games[1].entries[1].fingerprints, []);
  assert.throws(
    () => reader.parse(`<!DOCTYPE datafile [<!ENTITY x "test">]>${dat('Bad', game('G', rom('a', SHA)))}`),
    /DTD/
  );
  assert.throws(() => reader.parse(dat('Bad', game('G', rom('a', 'bad')))), /fingerprint/);
  assert.throws(
    () => reader.parse(dat('Bad', game('G', rom('a', SHA) + rom('a', SHA)))),
    /duplicate DAT entry/
  );
});

test('DAT catalogue replacement is explicit, parent relationships are local, and deletion removes only catalogue matches', () =>
  withTestDirectory('library-dat-', async (root) => {
    await writeFile(path.join(root, 'a.nes'), '123456789');
    await withLibrary(async ({ romRepository, repository, service, executor, catalogues }) => {
      const id = register(romRepository, root, 'a.nes');
      const source = path.join(root, 'input.dat');
      await writeFile(
        source,
        dat(
          'Catalogue',
          `<game name="Child" cloneof="Parent">${rom('a', SHA)}</game>${game('Parent', rom('b', OTHER_SHA))}`
        )
      );
      const receipt = await service.importDat(source, 'nes', false);
      assert.ok(receipt);
      assert.equal(receipt.games, 2);
      assert.equal(receipt.entries, 2);
      await service.inspectRom(id);
      const child = repository.definitionsForRom(id)[0];
      assert.equal(child.name, 'Child');
      assert.equal(repository.findDefinitionForRom(child.parentId!, id)?.name, 'Parent');
      assert.equal(repository.matchesForRom(id).length, 1);
      const invalid: DatCatalogueDefinition = {
        name: 'Catalogue',
        games: [
          {
            name: 'A',
            parent: 'B',
            entries: [{ filename: 'a', fingerprints: [{ algorithm: 'sha1', hash: SHA }] }]
          },
          { name: 'B', parent: 'A', entries: [] }
        ]
      };
      assert.throws(() => catalogues.importDat(invalid, 'nes', true), /Circular DAT parent/);
      assert.throws(
        () =>
          catalogues.importDat(
            { ...invalid, games: [{ ...invalid.games[0], parent: 'Missing' }] },
            'nes',
            true
          ),
        /parent not found/
      );
      await writeFile(source, dat('Catalogue', game('Other', rom('a', OTHER_SHA))));
      assert.equal(await service.importDat(source, 'nes', false), null);
      assert.equal(repository.matchesForRom(id).length, 1);
      const replaced = await service.importDat(source, 'nes', true);
      assert.equal(replaced?.id, receipt.id);
      assert.equal(repository.matchesForRom(id).length, 0);
      assert.equal(repository.contentsForRom(id).length, 1);
      assert.equal(service.listDats()[0].games, 1);
      const newMatch = catalogues.importDat(
        reader.parse(dat('Another', game('Alias', rom('a', SHA)))),
        'nes',
        false
      );
      assert.ok(newMatch);
      assert.equal(repository.matchesForRom(id).length, 1);
      assert.equal(service.removeDat(newMatch.id), true);
      assert.equal(repository.matchesForRom(id).length, 0);
      assert.ok(romRepository.findRom(id));
      assert.equal(repository.contentsForRom(id)[0].fingerprints.length, 3);
      assert.deepEqual(executor.findAll({ sql: 'PRAGMA foreign_key_check' }), []);
    });
  }));

test('direct inspection caches normalized fingerprints and rejects every contradictory comparable digest', () =>
  withTestDirectory('library-hashes-', async (root) => {
    await writeFile(path.join(root, 'a.nes'), '123456789');
    await withLibrary(async ({ romRepository, repository, service, catalogues }) => {
      const id = register(romRepository, root, 'a.nes');
      assert.equal((await service.evaluateRom(id)).status, 'pending');
      catalogues.importDat(
        reader.parse(
          dat('Exact', game('Release', `<rom name="a" crc="${CRC}" md5="${MD5}" sha1="${SHA}"/>`))
        ),
        'nes',
        false
      );
      catalogues.importDat(
        reader.parse(dat('Conflicting', game('Wrong', `<rom name="a" crc="${CRC}" sha1="${OTHER_SHA}"/>`))),
        'nes',
        false
      );
      catalogues.importDat(
        reader.parse(dat('CRC', game('Weaker', `<rom name="a" crc="${CRC}"/>`))),
        'nes',
        false
      );
      assert.equal((await service.inspectSystem('nes'))[0].status, 'inspected');
      const fingerprints = repository.contentsForRom(id)[0].fingerprints;
      assert.deepEqual(fingerprints, [
        { algorithm: 'crc32', hash: CRC },
        { algorithm: 'md5', hash: MD5 },
        { algorithm: 'sha1', hash: SHA }
      ]);
      assert.deepEqual(
        repository
          .matchesForRom(id)
          .map((match) => match.algorithm)
          .sort(),
        ['crc32', 'sha1']
      );
      const result = await service.evaluateRom(id);
      assert.equal(result.status, 'verified');
      assert.deepEqual(result.completeness, {
        status: 'complete',
        expected: 1,
        matched: 1,
        missing: 0,
        extra: 0,
        exact: true
      });
      assert.equal((await service.inspectRom(id))[0].status, 'cached');
      assert.equal(romRepository.findRom(id)?.toData().title, 'User title');
    });
  }));

test('content-equivalent catalogue definitions remain distinct matches but conflicting expected releases are ambiguous', () =>
  withTestDirectory('library-alias-', async (root) => {
    await writeFile(path.join(root, 'a.nes'), '123456789');
    await withLibrary(async ({ romRepository, service, catalogues }) => {
      const id = register(romRepository, root, 'a.nes');
      await service.inspectRom(id);
      catalogues.importDat(reader.parse(dat('A', game('Release', rom('a', SHA)))), 'nes', false);
      catalogues.importDat(reader.parse(dat('B', game('Alias', rom('renamed', SHA)))), 'nes', false);
      const aliases = await service.evaluateRom(id);
      assert.equal(aliases.status, 'verified');
      assert.equal(aliases.comparisons.length, 2);
      assert.equal(aliases.completeness?.exact, true);
      catalogues.importDat(
        reader.parse(dat('C', game('Other release', rom('a', SHA) + rom('b', OTHER_SHA)))),
        'nes',
        false
      );
      const conflict = await service.evaluateRom(id);
      assert.equal(conflict.status, 'ambiguous');
      assert.equal(conflict.completeness, null);
      assert.equal(conflict.comparisons.length, 3);
    });
  }));

test('real ZIP inspection hashes each member and counts extra content independently', () =>
  withTestDirectory('library-zip-', async (root) => {
    await writeFile(
      path.join(root, 'game.zip'),
      multiZip([
        ['disc/a.bin', 'one'],
        ['disc/b.bin', 'two'],
        ['readme.txt', 'extra'],
        ['disc/game.cue', 'FILE "a.bin" BINARY']
      ])
    );
    await withLibrary(async ({ romRepository, repository, service, catalogues }) => {
      const id = register(romRepository, root, 'game.zip');
      catalogues.importDat(
        reader.parse(dat('Disc', game('Release', rom('a', sha1('one')) + rom('b', sha1('two'))))),
        'nes',
        false
      );
      assert.equal((await service.inspectRom(id))[0].status, 'inspected');
      assert.deepEqual(
        repository.contentsForRom(id).map(({ entryPath }) => entryPath),
        ['disc/a.bin', 'disc/b.bin', 'readme.txt', 'disc/game.cue']
      );
      const result = await service.evaluateRom(id);
      assert.equal(result.status, 'verified');
      assert.deepEqual(result.completeness, {
        status: 'complete',
        expected: 2,
        matched: 2,
        missing: 0,
        extra: 1,
        exact: false
      });
    });
  }));

test('one actual file cannot satisfy two identical DAT entries; a non-greedy assignment can satisfy both', () =>
  withTestDirectory('library-assignment-', async (root) => {
    await writeFile(path.join(root, 'a.nes'), '123456789');
    await withLibrary(async ({ romRepository, repository, service, catalogues }) => {
      const id = register(romRepository, root, 'a.nes');
      catalogues.importDat(
        reader.parse(dat('Repeat', game('Release', rom('a', SHA) + rom('b', SHA)))),
        'nes',
        false
      );
      await service.inspectRom(id);
      assert.equal(repository.matchesForRom(id).length, 2);
      assert.deepEqual((await service.evaluateRom(id)).completeness, {
        status: 'partial',
        expected: 2,
        matched: 1,
        missing: 1,
        extra: 0,
        exact: false
      });
    });
    const edge = (contentId: number, datEntryId: number): ContentMatch => ({
      gameId: 1,
      contentId,
      datEntryId,
      algorithm: 'sha1'
    });
    const assigned = assignContents([edge(1, 1), edge(1, 2), edge(2, 1)]);
    assert.deepEqual(assigned.map(({ contentId, datEntryId }) => [contentId, datEntryId]).sort(), [
      [1, 2],
      [2, 1]
    ]);
  }));

test('hashless expected entries and incomplete inspection cannot establish missing content', () =>
  withTestDirectory('library-unknown-', async (root) => {
    await writeFile(path.join(root, 'a.bin'), '123456789');
    await writeFile(path.join(root, 'b.bin'), 'other');
    await withLibrary(async ({ romRepository, repository, service, catalogues }) => {
      const id = register(romRepository, root, 'a.bin', ['a.bin', 'b.bin'], 'psx');
      catalogues.importDat(
        reader.parse(
          dat('Unknown dump', game('Release', rom('a', SHA) + '<rom name="unknown" status="nodump"/>'))
        ),
        'psx',
        false
      );
      const targets = repository.targetsForRom(id);
      await service.inspectFile(targets[0].id);
      const partial = await service.evaluateRom(id);
      assert.equal(partial.status, 'pending');
      assert.equal(partial.comparisons[0].completeness.status, 'unknown');
      await service.inspectRom(id);
      const result = await service.evaluateRom(id);
      assert.equal(result.status, 'verified');
      assert.equal(result.completeness?.status, 'unknown');
      assert.equal(result.completeness?.missing, null);
    });
  }));

test('missing physical files retain historical identity, while changed files invalidate the old comparison', () =>
  withTestDirectory('library-availability-', async (root) => {
    const filename = path.join(root, 'a.nes');
    await writeFile(filename, '123456789');
    await withLibrary(async ({ romRepository, repository, service, catalogues }) => {
      const id = register(romRepository, root, 'a.nes');
      catalogues.importDat(reader.parse(dat('Exact', game('Release', rom('a', SHA)))), 'nes', false);
      await service.inspectRom(id);
      const gameId = repository.definitionsForRom(id)[0].id;
      await unlink(filename);
      assert.equal(romRepository.fileDetails(id)[0].availability, 'missing');
      const missing = await service.evaluateRom(id);
      assert.equal(missing.status, 'verified');
      assert.equal(missing.completeness?.status, 'missing');
      assert.equal((await service.inspectRom(id))[0].status, 'missing');
      assert.equal(repository.contentsForRom(id).length, 1);
      await writeFile(filename, 'different content');
      assert.equal(romRepository.fileDetails(id)[0].availability, 'changed');
      assert.equal((await service.evaluateRom(id)).status, 'pending');
      assert.equal((await service.inspectRom(id))[0].status, 'inspected');
      assert.equal(romRepository.fileDetails(id)[0].availability, 'available');
      assert.equal(repository.matchesForRom(id).length, 0);
      assert.equal((await service.evaluateRom(id)).status, 'unknown');
      assert.equal((await service.compareRom(id, gameId)).completeness.status, 'missing');
    });
  }));

test('CHD v4 and archived v5 headers use a separate digest and cannot verify disk completeness', () =>
  withTestDirectory('library-chd-', async (root) => {
    await writeFile(path.join(root, 'disc.chd'), chd(4, SHA));
    await writeFile(path.join(root, 'disc.zip'), multiZip([['inside.chd', chd(5, SHA)]]));
    await withLibrary(async ({ romRepository, repository, service, catalogues }) => {
      const direct = register(romRepository, root, 'disc.chd', ['disc.chd'], 'psx');
      const archived = register(romRepository, root, 'disc.zip', ['disc.zip'], 'psx');
      catalogues.importDat(
        reader.parse(dat('Disk', game('Disc', `<disk name="disc" sha1="${SHA}"/>`))),
        'psx',
        false
      );
      catalogues.importDat(reader.parse(dat('Raw', game('Raw ROM', rom('a', SHA)))), 'psx', false);
      for (const id of [direct, archived]) {
        assert.equal((await service.inspectRom(id))[0].status, 'inspected');
        assert.deepEqual(repository.contentsForRom(id)[0].fingerprints, [
          { algorithm: 'chd_sha1', hash: SHA }
        ]);
        assert.equal(repository.matchesForRom(id).length, 1);
        const result = await service.evaluateRom(id);
        assert.equal(result.status, 'probable');
        assert.equal(result.completeness?.status, 'unknown');
        assert.equal(result.completeness?.exact, false);
      }
    });
  }));

test('separate disc definitions do not establish playlist completeness; a coherent definition can', () =>
  withTestDirectory('library-playlist-', async (root) => {
    await mkdir(path.join(root, 'disc'));
    await writeFile(path.join(root, 'release.m3u'), 'disc/one.cue\ndisc/two.bin\n');
    await writeFile(path.join(root, 'disc/one.cue'), 'FILE "one.bin" BINARY\n');
    await writeFile(path.join(root, 'disc/one.bin'), 'one');
    await writeFile(path.join(root, 'disc/two.bin'), 'two');
    await withLibrary(async ({ romRepository, service, catalogues }) => {
      const id = register(
        romRepository,
        root,
        'release.m3u',
        ['release.m3u', 'disc/one.cue', 'disc/one.bin', 'disc/two.bin'],
        'psx'
      );
      catalogues.importDat(
        reader.parse(
          dat(
            'Individual discs',
            game('Disc 1', rom('one', sha1('one'))) + game('Disc 2', rom('two', sha1('two')))
          )
        ),
        'psx',
        false
      );
      await service.inspectRom(id);
      const separate = await service.evaluateRom(id);
      assert.equal(separate.status, 'unknown');
      assert.equal(separate.completeness, null);
      assert.ok(separate.comparisons.every(({ completeness }) => completeness.status === 'complete'));
      catalogues.importDat(
        reader.parse(dat('Full release', game('Release', rom('one', sha1('one')) + rom('two', sha1('two'))))),
        'psx',
        false
      );
      const coherent = await service.evaluateRom(id);
      assert.equal(coherent.status, 'verified');
      assert.equal(coherent.completeness?.exact, true);
      await writeFile(path.join(root, 'release.m3u'), 'disc/one.cue\ndisc/two.bin\ndisc/unregistered.bin\n');
      await service.inspectRom(id);
      const unregistered = await service.evaluateRom(id);
      assert.equal(unregistered.completeness, null);
    });
  }));

test('malformed archive members fail without partially publishing contents, and cancellation does not commit', () =>
  withTestDirectory('library-invalid-', async (root) => {
    const filename = path.join(root, 'bad.zip');
    await writeFile(
      filename,
      multiZip([
        ['a.bin', 'one'],
        ['../unsafe.bin', 'two']
      ])
    );
    await withLibrary(async ({ romRepository, repository, service }) => {
      const id = register(romRepository, root, 'bad.zip');
      const result = (await service.inspectRom(id))[0];
      assert.equal(result.status, 'error');
      assert.match(result.message ?? '', /Invalid archive member path/);
      assert.equal(repository.contentsForRom(id).length, 0);
    });
    const controller = new AbortController();
    const archives: ArchiveReader = {
      list: async () => [{ name: 'one.bin', size: 3, directory: false }],
      open: async () => {
        controller.abort();
        return Readable.from([Buffer.from('one')]);
      }
    };
    await withLibrary(async ({ romRepository, repository, service }) => {
      const id = register(romRepository, root, 'bad.zip');
      await assert.rejects(service.inspectRom(id, { signal: controller.signal }), { name: 'AbortError' });
      assert.equal(repository.targetsForRom(id)[0].inspectionStatus, 'pending');
      assert.equal(repository.contentsForRom(id).length, 0);
    }, archives);
  }));

test('a stale registered file snapshot cannot publish an inspection', () =>
  withTestDirectory('library-stale-', async (root) => {
    await writeFile(path.join(root, 'a.nes'), '123456789');
    await withLibrary(({ romRepository, repository, executor }) => {
      const id = register(romRepository, root, 'a.nes');
      const target = repository.targetsForRom(id)[0];
      executor.execute({ sql: 'UPDATE rom_files SET bytes = bytes + 1 WHERE id = ?' }, target.id);
      assert.throws(
        () =>
          romRepository.saveInspection(target, {
            bytes: target.bytes,
            modifiedAt: target.modifiedAt,
            status: 'inspected',
            contents: [
              { entryPath: null, bytes: target.bytes, fingerprints: [{ algorithm: 'sha1', hash: SHA }] }
            ]
          }),
        /changed during inspection/
      );
      assert.equal(repository.contentsForRom(id).length, 0);
    });
  }));

test('DAT matching follows system assignment without reinspection', () =>
  withTestDirectory('library-dat-system-', async (root) => {
    await writeFile(path.join(root, 'a.nes'), '123456789');
    await withLibrary(async ({ romRepository, repository, service, catalogues }) => {
      const id = register(romRepository, root, 'a.nes');
      const definition = reader.parse(dat('Shared', game('Release', rom('a', SHA))));
      const other = catalogues.importDat(definition, 'snes', false)!;
      await service.inspectRom(id);
      assert.equal(repository.matchesForRom(id).length, 0);
      const own = catalogues.importDat(definition, 'nes', false)!;
      assert.notEqual(own.id, other.id);
      const ownGame = repository.definitionsForRom(id)[0];
      assert.equal(ownGame.datId, own.id);
      assert.equal((await service.compareRom(id, ownGame.id)).completeness.status, 'complete');
      const contents = repository.contentsForRom(id);
      romRepository.assignSystem('snes', [id]);
      const otherGame = repository.definitionsForRom(id)[0];
      assert.equal(otherGame.datId, other.id);
      await assert.rejects(() => service.compareRom(id, ownGame.id), /not found for the ROM system/);
      assert.equal((await service.compareRom(id, otherGame.id)).completeness.status, 'complete');
      await assert.rejects(() => service.compareRom(id, 999999), /not found for the ROM system/);
      assert.deepEqual(repository.contentsForRom(id), contents);
      romRepository.assignSystem('psx', [id]);
      await assert.rejects(() => service.compareRom(id, otherGame.id), /not found for the ROM system/);
      assert.equal(repository.matchesForRom(id).length, 0);
      assert.deepEqual(repository.contentsForRom(id), contents);
    });
  }));

test('DAT browsing scopes literal searches and pages to a catalogue and returns recorded matches', async () => {
  await withTestDirectory('dat-browse-', async (root) => {
    await withLibrary(async ({ catalogues, service, romRepository }) => {
      const definition: DatCatalogueDefinition = {
        name: 'Browse',
        games: ['Alpha', 'Beta %', 'Gamma'].map((name) => ({
          name,
          parent: null,
          entries: [{ filename: 'game.nes', fingerprints: [{ algorithm: 'sha1', hash: SHA }] }]
        }))
      };
      const catalogue = catalogues.importDat(definition, 'nes', false)!;
      catalogues.importDat(definition, 'snes', false);
      const query = { datId: catalogue.id, search: '', offset: 1, limit: 1 };
      const page = service.queryDatGames(query);
      assert.equal(page.total, 3);
      assert.deepEqual(
        page.items.map(({ name }) => name),
        ['Beta %']
      );
      assert.equal(service.queryDatGames({ ...query, search: '%', offset: 0 }).total, 1);
      assert.equal(service.queryDatGames({ ...query, search: 'ALPHA', offset: 0 }).total, 1);
      assert.deepEqual(service.queryDatGames({ ...query, offset: 3 }), { items: [], total: 3 });
      const id = page.items[0].id;
      assert.deepEqual(service.getDatGame(id)?.matchingRoms, []);
      assert.equal(service.getDatGame(id)?.recordedCoverage, 'missing');
      await writeFile(path.join(root, 'game.nes'), '123456789');
      const romId = register(romRepository, root, 'game.nes');
      assert.equal(service.getDatGame(id)?.recordedCoverage, 'unknown');
      await service.inspectRom(romId);
      const details = service.getDatGame(id);
      assert.equal(details?.recordedCoverage, 'complete');
      assert.deepEqual(service.getDatCoverage(catalogue.id), {
        complete: 3,
        partial: 0,
        missing: 0,
        unknown: 0
      });
      assert.equal(service.queryDatGames({ ...query, coverage: 'complete' }).total, 3);
      assert.equal(service.queryDatGames({ ...query, coverage: 'missing' }).total, 0);
      assert.equal(service.queryDatGames({ ...query, coverage: 'complete' }).items[0].name, 'Beta %');
      assert.equal(details?.definition.name, 'Beta %');
      assert.deepEqual(details?.definition.entries[0].fingerprints, [{ algorithm: 'sha1', hash: SHA }]);
      assert.deepEqual(
        details?.matchingRoms.map((release) => release.id),
        [romId]
      );
      assert.equal(service.getDatGame(Number.MAX_SAFE_INTEGER), null);
    });
  });
});
