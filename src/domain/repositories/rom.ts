import type { RomFileData } from '../model/rom-file';
import type { Rom } from '../model/rom';
import type { RomEntryPointData } from '../model/rom-entry-point';
import type { RomDiskData } from '../model/rom-disk';

/** A logical release and the physical locations to register. */
export interface RomRegistrationInput {
  systemId: string;
  title: string;
  path: string;
  entryName: string;
  files: readonly string[];
  entryPoints?: readonly Omit<RomEntryPointData, 'id' | 'romId'>[];
  disks?: readonly Omit<RomDiskData, 'id' | 'romId'>[];
}

/** Expected registered location and file version for an atomic inspection update. */
export interface InspectionTarget extends RomFileData {
  path: string;
  entryName: string;
}

export interface RomRepository {
  findRom(id: string): Rom | null;
  entryPointsForRom(id: string): RomEntryPointData[];
  disksForRom(id: string): RomDiskData[];
  register(
    discoveries: readonly RomRegistrationInput[]
  ): Rom[];
  inspectionInventory(): ReadonlyMap<string, RomFileData>;
  remove(ids: readonly string[]): number;
  assignSystem(systemId: string, romIds: readonly string[]): number;
}
