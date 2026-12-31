import type { FileInspection, RomFileData } from '../model/rom-file';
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
  descriptorKnown?: boolean;
  entryPoints?: readonly Omit<RomEntryPointData, 'id' | 'romId'>[];
  disks?: readonly Omit<RomDiskData, 'id' | 'romId'>[];
}

/** Expected registered location and file version for an atomic inspection update. */
export interface InspectionTarget extends RomFileData {
  path: string;
  entryName: string;
}

export function sameInspectionTarget(left: InspectionTarget, right: InspectionTarget): boolean {
  return (
    left.id === right.id &&
    left.romId === right.romId &&
    left.path === right.path &&
    left.entryName === right.entryName &&
    left.relativePath === right.relativePath &&
    left.filename === right.filename &&
    left.bytes === right.bytes &&
    left.modifiedAt === right.modifiedAt &&
    left.inspectionStatus === right.inspectionStatus
  );
}

export interface RomRepository {
  rebuildMatches(scope: 'file' | 'rom' | 'system', id: number | string): void;
  saveInspections(inspections: readonly { target: InspectionTarget; inspection: FileInspection }[]): void;
  saveInspection(target: InspectionTarget, inspection: FileInspection): void;
  register(
    discoveries: readonly RomRegistrationInput[],
    inspections?: ReadonlyMap<string, FileInspection>
  ): Rom[];
  inspectionInventory(): ReadonlyMap<string, RomFileData>;
  relocate(id: string, directory: string, entryName: string): Rom;
  remove(ids: readonly string[]): number;
  assignSystem(systemId: string, romIds: readonly string[]): number;
}
