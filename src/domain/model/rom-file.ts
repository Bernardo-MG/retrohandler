import { isNumericId } from './numeric-identity';
import { isRomId } from './rom-identity';
import { RomContent, type RomContentData } from './rom-content';

export type InspectionStatus = 'pending' | 'inspected' | 'unsupported' | 'error';

export interface RomFileData {
  id: number;
  romId: string;
  relativePath: string;
  filename: string;
  bytes: number;
  modifiedAt: number | null;
  inspectionStatus: InspectionStatus;
}

export interface FileInspection {
  bytes: number;
  modifiedAt: number | null;
  status: Exclude<InspectionStatus, 'pending'>;
  contents: readonly Omit<RomContentData, 'id' | 'fileId'>[];
}

export function validateInspection(inspection: FileInspection): FileInspection {
  if (
    !Number.isSafeInteger(inspection.bytes) ||
    inspection.bytes < 0 ||
    (inspection.modifiedAt !== null && !Number.isFinite(inspection.modifiedAt)) ||
    !['inspected', 'unsupported', 'error'].includes(inspection.status) ||
    (inspection.status === 'inspected' && (inspection.modifiedAt === null || !inspection.contents.length)) ||
    (inspection.status === 'error' && inspection.contents.length > 0)
  ) {
    throw new Error('Invalid physical file inspection.');
  }
  const paths = new Set<string | null>();
  const contents = inspection.contents.map((content) => {
    const { entryPath, bytes, fingerprints } = RomContent.validate(content);
    if (
      paths.has(entryPath) ||
      (entryPath === null && (inspection.contents.length !== 1 || content.bytes !== inspection.bytes)) ||
      (inspection.status === 'inspected' && !fingerprints.length)
    ) {
      throw new Error('Invalid or duplicate inspected content.');
    }
    paths.add(entryPath);
    return { entryPath, bytes, fingerprints };
  });
  return { ...inspection, contents };
}

/** Registered file state; a new physical version invalidates its inspection. */
export class RomFile {

  private state: RomFileData;

  constructor(data: RomFileData) {
    if (
      !isNumericId(data.id) ||
      !isRomId(data.romId) ||
      !data.filename ||
      data.filename === '.' ||
      data.filename === '..' ||
      /[/\\\0]/.test(data.filename) ||
      /\0/.test(data.relativePath) ||
      !Number.isSafeInteger(data.bytes) ||
      data.bytes < 0 ||
      (data.modifiedAt !== null && !Number.isFinite(data.modifiedAt)) ||
      (data.inspectionStatus === 'inspected' && data.modifiedAt === null) ||
      !['pending', 'inspected', 'unsupported', 'error'].includes(data.inspectionStatus)
    ) {
      throw new Error('Invalid registered physical file.');
    }
    this.state = { ...data };
  }

  // Public methods

  public inspect(input: FileInspection): FileInspection {
    const inspection = validateInspection(input);
    this.state = {
      ...this.state,
      bytes: inspection.bytes,
      modifiedAt: inspection.modifiedAt,
      inspectionStatus: inspection.status
    };
    return inspection;
  }

  public observe(bytes: number, modifiedAt: number | null): boolean {
    if (bytes === this.state.bytes && modifiedAt === this.state.modifiedAt) {
      return false;
    }
    this.state = new RomFile({ ...this.state, bytes, modifiedAt, inspectionStatus: 'pending' }).toData();
    return true;
  }

  /** A different physical location invalidates evidence even when size and timestamp match. */
  public relocate(
    relativePath: string,
    filename: string,
    bytes: number,
    modifiedAt: number | null,
    locationChanged: boolean
  ): boolean {
    if (!locationChanged && relativePath === this.state.relativePath && filename === this.state.filename) {
      return this.observe(bytes, modifiedAt);
    }
    this.state = new RomFile({
      ...this.state,
      relativePath,
      filename,
      bytes,
      modifiedAt,
      inspectionStatus: 'pending'
    }).toData();
    return true;
  }

  public toData(): RomFileData {
    return { ...this.state };
  }

}
