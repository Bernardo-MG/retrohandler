import { refreshDatMatches } from './dat-matches';
import { SqliteCompanyRepository } from './company';
import { randomUUID } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { isSystemId } from '../../../domain/model/system-identity';
import { isFilenameSegment } from '../../components/filesystem/filename';
import { childOf, resolveSafeDirectorySync } from '../../components/filesystem/paths';
import type { QueryExecutor } from '../../components/sqlite';
import { RomFile, type RomFileData, type FileInspection } from '../../../domain/model/rom-file';
import { Rom, type RomData } from '../../../domain/model/rom';
import { RomEntryPoint, type RomEntryPointData } from '../../../domain/model/rom-entry-point';
import { RomDisk, type RomDiskData } from '../../../domain/model/rom-disk';
import type { RomFileDetails } from '../../../contracts/library/rom-file-details';
import {
  sameInspectionTarget,
  type InspectionTarget,
  type RomRepository,
  type RomRegistrationInput
} from '../../../domain/repositories/rom';
import { isRomId } from '../../../domain/model/rom-identity';
import type { RomFileReader } from '../../library/library-ports';

type ObservedFile = Pick<RomFileData, 'relativePath' | 'filename' | 'bytes'> & {
  modifiedAt: number;
};

type ObservedRom = Omit<RomRegistrationInput, 'files'> & { files: ObservedFile[] };

/** Persist logical ROMs and their physical file inventory without writing to ROM locations. */
export class SqliteRomRepository implements RomRepository, RomFileReader {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  /** System changes affect the logical release, not its physical inventory or fingerprints. */
  public assignSystem(systemId: string, romIds: readonly string[]): number {
    if (!isSystemId(systemId)) {
      throw new Error('Invalid system ID.');
    }
    if (!Array.isArray(romIds)) {
      throw new Error('Select at least one valid ROM.');
    }
    const ids = [...new Set(romIds)];
    if (!ids.length || ids.some((id) => !isRomId(id))) {
      throw new Error('Select at least one valid ROM.');
    }
    return this.executor.transaction(() => {
      for (const id of ids) {
        if (!this.executor.execute('rom.assignSystem', systemId, id)) {
          throw new Error(`ROM not found in the library: ${id}`);
        }
        this.executor.execute('identification.deleteRomMatches', id);
        refreshDatMatches(this.executor, 'matchRomScope', id);
      }
      return ids.length;
    });
  }

  public fileDetails(id: string): RomFileDetails[] {
    this.requireRom(id);
    return this.filesForRom(id).map((file) => ({
      ...file,
      availability: 'available'
    }));
  }

  public filesForRom(id: string): RomFileData[] {
    return this.executor.findAll<RomFileData>('rom.filesForRom', id).map((row) => new RomFile(row).toData());
  }

  public findRom(id: string): Rom | null {
    const row = this.executor.findOne<RomData>('rom.findRom', id);
    return row ? new Rom(row) : null;
  }

  public entryPointsForRom(id: string): RomEntryPointData[] {
    return this.executor.findAll<RomEntryPointData>('rom.entryPointsForRom', id)
      .map((row) => new RomEntryPoint(row).toData());
  }

  public disksForRom(id: string): RomDiskData[] {
    return this.executor.findAll<RomDiskData>('rom.disksForRom', id)
      .map((row) => new RomDisk(row).toData());
  }

  public inspectionInventory(): ReadonlyMap<string, RomFileData> {
    return this.inventory().files;
  }

  public register(
    discoveries: readonly RomRegistrationInput[],
    inspections?: ReadonlyMap<string, FileInspection>
  ): Rom[] {
    if (inspections && !inspections.size) {
      const { locations } = this.inventory();
      return discoveries
        .map((d) => locations.get(this.locationKey(path.join(d.path, d.entryName))))
        .filter((rom): rom is RomData => rom !== undefined)
        .map((rom) => new Rom(rom));
    }
    return this.executor.transaction(() => {
      const { locations, files } = this.inventory();
      const registered = new Map<string, RomData>();
      const affected = new Set<string>();
      for (const discovery of discoveries) {
        const observed = inspections
          ? {
              ...discovery,
              files: discovery.files.flatMap((filename) => {
                const inspection = inspections.get(this.locationKey(filename));
                return inspection
                  ? [
                      {
                        relativePath: path.relative(discovery.path, path.dirname(filename)) || '.',
                        filename: path.basename(filename),
                        bytes: inspection.bytes,
                        modifiedAt: inspection.modifiedAt!
                      }
                    ]
                  : [];
              })
            }
          : this.observe(discovery);
        const key = this.locationKey(path.join(observed.path, observed.entryName));
        let rom = locations.get(key);
        if (!rom) {
          if (inspections && observed.files.length !== discovery.files.length) {
            throw new Error('New ROM overlaps an existing physical inventory.');
          }
          rom = this.insertRom(observed);
          locations.set(key, rom);
          for (const input of discovery.entryPoints ?? []) {
            const entry = new RomEntryPoint({ ...input, id: 1, romId: rom.id }).toData();
            this.executor.execute('rom.insertEntryPoint', rom.id, entry.relativePath, entry.label);
          }
          for (const input of discovery.disks ?? []) {
            const disk = new RomDisk({ ...input, id: 1, romId: rom.id }).toData();
            this.executor.execute(
              'rom.insertDisk', rom.id, disk.relativePath, disk.number, disk.side, disk.label, disk.order
            );
          }
        }
        for (const file of observed.files) {
          const filename = this.locationKey(path.join(observed.path, file.relativePath, file.filename));
          const existing = files.get(filename);
          if (existing && existing.romId !== rom.id) {
            throw new Error(`Physical file already belongs to another ROM: ${filename}`);
          }
          if (!existing) {
            this.executor.execute(
              'rom.insertFile',
              rom.id,
              file.relativePath,
              file.filename,
              file.bytes,
              file.modifiedAt
            );
            // Read back the database-generated ID for any repeated discovery in this batch.
            const inserted = this.executor.findRequired<RomFileData>(
              'rom.findFile',
              rom.id,
              file.relativePath,
              file.filename
            );
            files.set(filename, new RomFile(inserted).toData());
          } else if (!inspections) {
            const model = new RomFile(existing);
            if (model.observe(file.bytes, file.modifiedAt)) {
              const updated = model.toData();
              this.executor.execute('rom.deleteContents', existing.id);
              this.executor.execute('rom.updateFile', updated.bytes, updated.modifiedAt, existing.id);
              files.set(filename, updated);
            }
          }
          const inspection = inspections?.get(filename);
          if (inspection) {
            const target = files.get(filename)!;
            this.writeInspection(target, inspection);
            affected.add(rom.systemId);
          }
        }
        if (discovery.descriptorKnown !== undefined) {
          this.executor.execute('rom.setDescriptorEvidence', Number(discovery.descriptorKnown), rom.id);
        }
        registered.set(rom.id, rom);
      }
      for (const system of affected) {
        this.executor.execute('identification.deleteSystemMatches', system);
        refreshDatMatches(this.executor, 'matchSystemScope', system);
      }
      return [...registered.values()].map((rom) => new Rom(rom));
    });
  }

  /** Relocate records to files the user has already moved; never move files ourselves. */
  public relocate(id: string, directory: string, entryName: string): Rom {
    if (!path.isAbsolute(directory) || !isFilenameSegment(entryName)) {
      throw new Error('Invalid ROM relocation target.');
    }
    return this.executor.transaction(() => {
      const rom = this.requireRom(id).toData();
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
      this.executor.execute('rom.relocateRom', observed.path, entryName, id);
      for (const { file, replacement, key } of relocated) {
        const model = new RomFile(file);
        if (
          model.relocate(
            replacement.relativePath,
            replacement.filename,
            replacement.bytes,
            replacement.modifiedAt,
            key !== this.fileKey(rom, file)
          )
        ) {
          const updated = model.toData();
          this.executor.execute('rom.deleteContents', file.id);
          this.executor.execute(
            'rom.relocateFile',
            updated.relativePath,
            updated.filename,
            updated.bytes,
            updated.modifiedAt,
            updated.id
          );
        }
      }
      return this.requireRom(id);
    });
  }

  /** Forget ROM records, including orphaned groups and companies, not physical files. */
  public remove(ids: readonly string[]): number {
    return this.executor.transaction(() => {
      const unique = new Set(ids);
      for (const id of unique) {
        this.requireRom(id);
        this.executor.execute('rom.removeRom', id);
      }
      this.executor.execute('rom.deleteUnusedGames');
      new SqliteCompanyRepository(this.executor).removeUnused();
      return unique.size;
    });
  }

  public rebuildMatches(scope: 'file' | 'rom' | 'system', id: number | string): void {
    const scopes = {
      file: ['deleteFileMatches', 'matchFileScope'],
      rom: ['deleteRomMatches', 'matchRomScope'],
      system: ['deleteSystemMatches', 'matchSystemScope']
    } as const;
    const [remove, match] = scopes[scope];
    this.executor.transaction(() => {
      this.executor.execute(`identification.${remove}`, id);
      refreshDatMatches(this.executor, match, id);
    });
  }

  public saveInspection(target: InspectionTarget, input: FileInspection): void {
    this.saveInspections([{ target, inspection: input }]);
  }

  public saveInspections(
    inspections: readonly { target: InspectionTarget; inspection: FileInspection }[]
  ): void {
    if (!inspections.length) {
      return;
    }
    this.executor.transaction(() => {
      for (const { target, inspection: input } of inspections) {
        const current = this.executor.findOne<InspectionTarget>('identification.findTarget', target.id);
        if (!current || !sameInspectionTarget(current, target)) {
          throw new Error('Registered physical file changed during inspection.');
        }
        this.writeInspection(target, input);
        refreshDatMatches(this.executor, 'matchFileScope', target.id);
      }
    });
  }

  private writeInspection(target: RomFileData, input: FileInspection): void {
    const file = new RomFile(target);
    const inspection = file.inspect(input);
    const updated = file.toData();
    this.executor.execute('identification.deleteContents', target.id);
    for (const content of inspection.contents) {
      const id = this.executor.findRequired<{ id: number }>(
        'identification.insertContent',
        target.id,
        content.entryPath,
        content.bytes
      ).id;
      for (const { algorithm, hash } of content.fingerprints) {
        this.executor.execute('identification.insertFingerprint', id, algorithm, hash);
      }
    }
    this.executor.execute(
      'identification.updateInspection',
      updated.bytes,
      updated.modifiedAt,
      updated.inspectionStatus,
      target.id
    );
  }

  // Private methods

  private fileKey(rom: RomData, file: RomFileData): string {
    return this.locationKey(path.join(rom.path, file.relativePath, file.filename));
  }

  private insertRom(rom: ObservedRom): RomData {
    const id = randomUUID();
    this.executor.execute('rom.insertRom', id, rom.systemId, rom.title, rom.path, rom.entryName);
    return this.executor.findRequired<RomData>('rom.findRom', id);
  }

  private inventory(): { locations: Map<string, RomData>; files: Map<string, RomFileData> } {
    const roms = this.executor.findAll<RomData>('rom.listRoms');
    const byId = new Map(roms.map((rom) => [rom.id, rom]));
    const locations = new Map(roms.map((rom) => [this.locationKey(path.join(rom.path, rom.entryName)), rom]));
    const files = new Map<string, RomFileData>();
    for (const file of this.executor.findAll<RomFileData>('rom.listFiles')) {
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

  private observe(discovery: RomRegistrationInput): ObservedRom {
    const title = Rom.validTitle(discovery.title);
    if (
      !isSystemId(discovery.systemId) ||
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
      const sameEntry = entryInfo.isFile() && this.locationKey(input) === this.locationKey(entry);
      const parent = sameEntry ? root : resolveSafeDirectorySync(path.dirname(input));
      const filename = path.basename(input);
      const absolute = path.join(parent, filename);
      if (!isFilenameSegment(filename) || !childOf(boundary, absolute)) {
        throw new Error('Physical file is outside the ROM boundary.');
      }
      const info = sameEntry ? entryInfo : lstatSync(absolute);
      if (
        !info.isFile() ||
        (!sameEntry && this.locationKey(realpathSync.native(absolute)) !== this.locationKey(absolute))
      ) {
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

  private requireRom(id: string): Rom {
    const rom = this.findRom(id);
    if (!rom) {
      throw new Error('ROM not found in the library.');
    }
    return rom;
  }

}
