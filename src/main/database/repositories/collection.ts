import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { isSystemId } from '../../../contracts/system-id';
import { isFilenameSegment } from '../../components/filesystem/filename';
import { statIfExistsSync } from '../../components/filesystem/file-reader';
import { childOf, resolveSafeDirectorySync } from '../../components/filesystem/paths';
import type { QueryExecutor } from '../../components/sqlite';
import type {
  CollectionFile,
  CollectionRom,
  DiscoveredRom,
  FileAvailability
} from '../../../domain/collection';
import type { CollectionFileDetails } from '../../../contracts/collection';
import type { CollectionRegistration } from '../../../domain/repositories';
import { optionalMetadataText } from '../../../domain/metadata-values';

type ObservedFile = Pick<CollectionFile, 'relativePath' | 'filename' | 'bytes'> & {
  modifiedAt: number;
};

type ObservedRom = Omit<DiscoveredRom, 'files'> & { files: ObservedFile[] };

/** Persist logical ROMs and their physical file inventory without writing to ROM locations. */
export class SqliteCollectionRepository implements CollectionRegistration {
  constructor(private readonly executor: QueryExecutor) {}

  public register(discoveries: readonly DiscoveredRom[]): CollectionRom[] {
    return this.executor.transaction(() => {
      const { locations, files } = this.inventory();
      const registered = new Map<string, CollectionRom>();
      for (const discovery of discoveries) {
        const observed = this.observe(discovery);
        const key = this.locationKey(path.join(observed.path, observed.entryName));
        let rom = locations.get(key);
        if (!rom) {
          rom = this.insertRom(observed);
          locations.set(key, rom);
        }
        for (const file of observed.files) {
          const filename = this.locationKey(path.join(observed.path, file.relativePath, file.filename));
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

  public fileDetails(id: string): CollectionFileDetails[] {
    const rom = this.requireRom(id);
    return this.filesForRom(id).map((file) => ({
      ...file,
      availability: this.availability(rom, file)
    }));
  }

  /** Relocate records to files the user has already moved; never move files ourselves. */
  public relocate(id: string, directory: string, entryName: string): CollectionRom {
    if (!path.isAbsolute(directory) || !isFilenameSegment(entryName)) {
      throw new Error('Invalid ROM relocation target.');
    }
    return this.executor.transaction(() => {
      const rom = this.requireRom(id);
      const inventory = this.filesForRom(id);
      const entryKey = this.locationKey(path.join(rom.path, rom.entryName));
      const entryIsFile = inventory.some((file) => this.fileKey(rom, file) === entryKey);
      const destinations = inventory.map((file) => {
        if (entryIsFile) {
          return path.join(
            directory,
            file.relativePath,
            this.fileKey(rom, file) === entryKey ? entryName : file.filename
          );
        }
        const absolute = path.resolve(rom.path, file.relativePath, file.filename);
        const oldBoundary = path.join(rom.path, rom.entryName);
        if (!childOf(oldBoundary, absolute)) {
          throw new Error('Registered physical file is outside the ROM boundary.');
        }
        return path.join(directory, entryName, path.relative(oldBoundary, absolute));
      });
      const observed = this.observe({ ...rom, path: directory, entryName, files: destinations });
      const { locations, files } = this.inventory();
      const existing = locations.get(this.locationKey(path.join(observed.path, observed.entryName)));
      if (existing && existing.id !== id) {
        throw new Error('ROM entry already belongs to another ROM.');
      }
      if (observed.files.length !== inventory.length) {
        throw new Error('Relocation would merge physical files.');
      }
      const observedByPath = new Map(
        observed.files.map((file) => [
          this.locationKey(path.join(observed.path, file.relativePath, file.filename)),
          file
        ])
      );
      const relocated = inventory.map((file, index) => {
        const key = this.locationKey(realpathSync.native(destinations[index]));
        const replacement = observedByPath.get(key);
        const owner = files.get(key);
        if (!replacement || (owner && owner.id !== file.id)) {
          throw new Error('Relocation target is already registered or is not a unique physical file.');
        }
        return { file, replacement, key };
      });
      this.executor.execute('collection.relocateRom', observed.path, entryName, id);
      for (const { file, replacement, key } of relocated) {
        if (
          key !== this.fileKey(rom, file) ||
          file.relativePath !== replacement.relativePath ||
          file.filename !== replacement.filename ||
          file.bytes !== replacement.bytes ||
          file.modifiedAt !== replacement.modifiedAt
        ) {
          // Relocation can point to different content even when timestamps and sizes match.
          this.executor.execute('collection.deleteContents', file.id);
          this.executor.execute(
            'collection.relocateFile',
            replacement.relativePath,
            replacement.filename,
            replacement.bytes,
            replacement.modifiedAt,
            file.id
          );
        }
      }
      return this.requireRom(id);
    });
  }

  /** Forget collection records, including orphaned groups and companies, not physical files. */
  public remove(ids: readonly string[]): number {
    return this.executor.transaction(() => {
      const unique = new Set(ids);
      for (const id of unique) {
        this.requireRom(id);
        this.executor.execute('collection.removeRom', id);
      }
      this.executor.execute('collection.deleteUnusedGames');
      this.executor.execute('collection.deleteUnusedCompanies');
      return unique.size;
    });
  }

  private requireRom(id: string): CollectionRom {
    const rom = this.findRom(id);
    if (!rom) {
      throw new Error('ROM not found in the collection.');
    }
    return rom;
  }

  private inventory(): { locations: Map<string, CollectionRom>; files: Map<string, CollectionFile> } {
    const roms = this.executor.findAll<CollectionRom>('collection.listRoms');
    const byId = new Map(roms.map((rom) => [rom.id, rom]));
    const locations = new Map(roms.map((rom) => [this.locationKey(path.join(rom.path, rom.entryName)), rom]));
    const files = new Map<string, CollectionFile>();
    for (const file of this.executor.findAll<CollectionFile>('collection.listFiles')) {
      const rom = byId.get(file.romId);
      if (!rom) {
        throw new Error('Physical file has no registered ROM.');
      }
      const key = this.fileKey(rom, file);
      if (files.has(key)) {
        throw new Error(`Duplicate registered physical file: ${key}`);
      }
      files.set(key, file);
    }
    return { locations, files };
  }

  private locationKey(filename: string): string {
    const normalized = path.normalize(filename);
    return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
  }

  private fileKey(rom: CollectionRom, file: CollectionFile): string {
    return this.locationKey(path.join(rom.path, file.relativePath, file.filename));
  }

  private availability(rom: CollectionRom, file: CollectionFile): FileAvailability {
    try {
      const filename = path.resolve(rom.path, file.relativePath, file.filename);
      if (!isFilenameSegment(file.filename) || !childOf(rom.path, filename)) {
        return 'unavailable';
      }
      const parent = resolveSafeDirectorySync(path.dirname(filename));
      if (this.locationKey(parent) !== this.locationKey(path.dirname(filename))) {
        return 'unavailable';
      }
      const info = statIfExistsSync(filename);
      if (!info) {
        return 'missing';
      }
      if (!info.isFile() || this.locationKey(realpathSync.native(filename)) !== this.locationKey(filename)) {
        return 'unavailable';
      }
      return info.size === file.bytes && info.mtimeMs === file.modifiedAt ? 'available' : 'changed';
    } catch {
      return 'unavailable';
    }
  }

  private insertRom(rom: ObservedRom): CollectionRom {
    const id = randomUUID();
    this.executor.execute('collection.insertRom', id, rom.systemId, rom.title, rom.path, rom.entryName);
    return this.executor.findRequired<CollectionRom>('collection.findRom', id);
  }

  private observe(discovery: DiscoveredRom): ObservedRom {
    const title = optionalMetadataText(discovery.title);
    if (
      !isSystemId(discovery.systemId) ||
      !title ||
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
      this.locationKey(realpathSync.native(entry)) !== this.locationKey(entry)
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
      if (!info.isFile() || this.locationKey(realpathSync.native(absolute)) !== this.locationKey(absolute)) {
        throw new Error('Unsafe physical ROM file.');
      }
      files.set(this.locationKey(absolute), {
        relativePath: path.relative(root, parent) || '.',
        filename,
        bytes: info.size,
        modifiedAt: info.mtimeMs
      });
    }
    if (entryInfo.isFile() && !files.has(this.locationKey(entry))) {
      throw new Error('ROM entry is missing from its physical file inventory.');
    }
    return { ...discovery, title, path: root, files: [...files.values()] };
  }
}
