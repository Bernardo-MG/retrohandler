import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { isSystemId } from '../../../contracts/system-id';
import { isFilenameSegment } from '../../components/filesystem/filename';
import { childOf, resolveSafeDirectorySync } from '../../components/filesystem/paths';
import type { QueryExecutor } from '../../components/sqlite';
import type { CollectionFile, CollectionRom, DiscoveredRom } from '../../contracts/collection';

type ObservedFile = Pick<CollectionFile, 'relativePath' | 'filename' | 'bytes'> & {
  modifiedAt: number;
};

type ObservedRom = Omit<DiscoveredRom, 'files'> & { files: ObservedFile[] };

function locationKey(filename: string): string {
  const normalized = path.normalize(filename);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/** Persist logical ROMs and their physical file inventory without writing to ROM locations. */
export class SqliteCollectionRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public register(discoveries: readonly DiscoveredRom[]): CollectionRom[] {
    return this.executor.transaction(() => {
      const roms = this.executor.findAll<CollectionRom>('collection.listRoms');
      const byId = new Map(roms.map((rom) => [rom.id, rom]));
      const locations = new Map(roms.map((rom) => [locationKey(path.join(rom.path, rom.entryName)), rom]));
      const files = new Map<string, CollectionFile>();
      for (const file of this.executor.findAll<CollectionFile>('collection.listFiles')) {
        const rom = byId.get(file.romId);
        if (!rom) {
          throw new Error('Physical file has no registered ROM.');
        }
        const key = locationKey(path.join(rom.path, file.relativePath, file.filename));
        if (files.has(key)) {
          throw new Error(`Duplicate registered physical file: ${key}`);
        }
        files.set(key, file);
      }
      const registered = new Map<string, CollectionRom>();
      for (const discovery of discoveries) {
        const observed = this.observe(discovery);
        const key = locationKey(path.join(observed.path, observed.entryName));
        let rom = locations.get(key);
        if (!rom) {
          rom = this.insertRom(observed);
          locations.set(key, rom);
        }
        for (const file of observed.files) {
          const filename = locationKey(path.join(observed.path, file.relativePath, file.filename));
          const existing = files.get(filename);
          if (existing && existing.romId !== rom.id) {
            throw new Error(`Physical file already belongs to another ROM: ${filename}`);
          }
          if (!existing) {
            this.executor.execute(
              'collection.insertFile',
              rom.id,
              file.relativePath,
              file.filename,
              file.bytes,
              file.modifiedAt
            );
            // Read back the database-generated ID for any repeated discovery in this batch.
            const inserted = this.executor.findRequired<CollectionFile>(
              'collection.findFile',
              rom.id,
              file.relativePath,
              file.filename
            );
            files.set(filename, inserted);
          } else if (existing.bytes !== file.bytes || existing.modifiedAt !== file.modifiedAt) {
            this.executor.execute('collection.deleteContents', existing.id);
            this.executor.execute('collection.updateFile', file.bytes, file.modifiedAt, existing.id);
            files.set(filename, {
              ...existing,
              bytes: file.bytes,
              modifiedAt: file.modifiedAt,
              inspectionStatus: 'pending'
            });
          }
        }
        registered.set(rom.id, rom);
      }
      return [...registered.values()];
    });
  }

  public findRom(id: string): CollectionRom | null {
    return this.executor.findOne<CollectionRom>('collection.findRom', id);
  }

  public filesForRom(id: string): CollectionFile[] {
    return this.executor.findAll<CollectionFile>('collection.filesForRom', id);
  }

  private insertRom(rom: ObservedRom): CollectionRom {
    const id = randomUUID();
    this.executor.execute('collection.insertRom', id, rom.systemId, rom.title, rom.path, rom.entryName);
    return this.executor.findRequired<CollectionRom>('collection.findRom', id);
  }

  private observe(discovery: DiscoveredRom): ObservedRom {
    if (
      !isSystemId(discovery.systemId) ||
      !discovery.title.trim() ||
      !path.isAbsolute(discovery.path) ||
      !isFilenameSegment(discovery.entryName) ||
      !discovery.files.length
    ) {
      throw new Error('Invalid discovered ROM.');
    }
    const root = resolveSafeDirectorySync(discovery.path);
    const entry = path.join(root, discovery.entryName);
    const entryInfo = lstatSync(entry);
    if (
      (!entryInfo.isDirectory() && !entryInfo.isFile()) ||
      locationKey(realpathSync.native(entry)) !== locationKey(entry)
    ) {
      throw new Error('Unsafe ROM entry.');
    }
    const boundary = entryInfo.isDirectory() ? entry : root;
    const files = new Map<string, ObservedFile>();
    for (const input of discovery.files) {
      if (!path.isAbsolute(input)) {
        throw new Error('Physical file path must be absolute.');
      }
      const parent = resolveSafeDirectorySync(path.dirname(input));
      const filename = path.basename(input);
      const absolute = path.join(parent, filename);
      if (!isFilenameSegment(filename) || !childOf(boundary, absolute)) {
        throw new Error('Physical file is outside the ROM boundary.');
      }
      const info = lstatSync(absolute);
      if (!info.isFile() || locationKey(realpathSync.native(absolute)) !== locationKey(absolute)) {
        throw new Error('Unsafe physical ROM file.');
      }
      files.set(locationKey(absolute), {
        relativePath: path.relative(root, parent) || '.',
        filename,
        bytes: info.size,
        modifiedAt: info.mtimeMs
      });
    }
    if (entryInfo.isFile() && !files.has(locationKey(entry))) {
      throw new Error('ROM entry is missing from its physical file inventory.');
    }
    return { ...discovery, title: discovery.title.trim(), path: root, files: [...files.values()] };
  }
}
