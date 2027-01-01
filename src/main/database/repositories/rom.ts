import { SqliteCompanyRepository } from './company';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { isSystemId } from '../../../domain/model/system-identity';
import type { QueryExecutor } from '../../components/sqlite';
import { Rom, type RomData } from '../../../domain/model/rom';
import { RomEntryPoint, type RomEntryPointData } from '../../../domain/model/rom-entry-point';
import { RomDisk, type RomDiskData } from '../../../domain/model/rom-disk';
import { type RomRepository, type RomRegistrationInput } from '../../../domain/repositories/rom';
import { isRomId } from '../../../domain/model/rom-identity';

/** Persist logical releases and launch paths without accessing ROM files. */
export class SqliteRomRepository implements RomRepository {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  /** Change the registered system; validation is invalidated by the database. */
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
      }
      return ids.length;
    });
  }

  public findRom(id: string): Rom | null {
    const row = this.executor.findOne<RomData>('rom.findRom', id);
    return row ? new Rom(row) : null;
  }

  public entryPointsForRom(id: string): RomEntryPointData[] {
    return this.executor
      .findAll<RomEntryPointData>('rom.entryPointsForRom', id)
      .map((row) => new RomEntryPoint(row).toData());
  }

  public disksForRom(id: string): RomDiskData[] {
    return this.executor.findAll<RomDiskData>('rom.disksForRom', id).map((row) => new RomDisk(row).toData());
  }

  public register(discoveries: readonly RomRegistrationInput[]): Rom[] {
    return this.executor.transaction(() =>
      discoveries.map((discovery) => {
        if (!path.isAbsolute(discovery.path)) {
          throw new Error('Invalid discovered ROM directory.');
        }
        const rom = new Rom({
          id: randomUUID(),
          gameId: null,
          systemId: discovery.systemId,
          title: discovery.title,
          version: null,
          path: path.normalize(discovery.path)
        });
        const data = rom.toData();
        this.executor.execute('rom.insertRom', data.id, data.systemId, data.title, data.path);
        for (const input of discovery.entryPoints ?? []) {
          const entry = new RomEntryPoint({ ...input, id: 1, romId: data.id }).toData();
          this.executor.execute('rom.insertEntryPoint', data.id, entry.relativePath, entry.label);
        }
        for (const input of discovery.disks ?? []) {
          const disk = new RomDisk({ ...input, id: 1, romId: data.id }).toData();
          this.executor.execute(
            'rom.insertDisk',
            data.id,
            disk.relativePath,
            disk.number,
            disk.side,
            disk.label,
            disk.order
          );
        }
        return rom;
      })
    );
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

  // Private methods

  private requireRom(id: string): Rom {
    const rom = this.findRom(id);
    if (!rom) {
      throw new Error('ROM not found in the library.');
    }
    return rom;
  }

}
