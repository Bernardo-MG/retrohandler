import type { Rom } from '../model/rom';
import type { RomEntryPointData } from '../model/rom-entry-point';
import type { RomDiskData } from '../model/rom-disk';

/** A logical release with its base directory and selected relative launch paths. */
export interface RomRegistrationInput {
  systemId: string;
  title: string;
  path: string;
  entryPoints?: readonly Omit<RomEntryPointData, 'id' | 'romId'>[];
  disks?: readonly Omit<RomDiskData, 'id' | 'romId'>[];
}

export interface RomRepository {
  findRom(id: string): Rom | null;
  listForSystem(systemId: string): Rom[];
  entryPointsForRom(id: string): RomEntryPointData[];
  disksForRom(id: string): RomDiskData[];
  updateLaunchPaths(
    id: string,
    entryPoints: readonly Omit<RomEntryPointData, 'id' | 'romId'>[],
    disks: readonly Omit<RomDiskData, 'id' | 'romId'>[]
  ): void;
  register(discoveries: readonly RomRegistrationInput[]): Rom[];
  remove(ids: readonly string[]): number;
  assignSystem(systemId: string, romIds: readonly string[]): number;
}
