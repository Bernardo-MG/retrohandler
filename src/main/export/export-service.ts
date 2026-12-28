import type { ExportOptions, ExportReceipt } from '../../contracts/plugins/export';
import type { RomExportEntry } from '../plugins/capabilities';
import type { FileDestination } from '../components/filesystem/file-destination';
import {
  FolderExportError,
  type Exporter,
  type ExportValidator,
  type FolderExport
} from '../plugins/capabilities';
import type { ExportInputPreparer } from './export-input-preparer';

export type ExportSelection = ReturnType<ExportValidator['validate']> & {
  readonly destination: FileDestination;
  readonly includeArtwork: boolean;
};

interface ExportPlan {
  readonly folders: readonly FolderExport[];
  readonly warnings: readonly string[];
  readonly skippedRoms: number;
}

/** Coordinate validation, selection and sequential single-folder exports. */
export class ExportService {

  public readonly description: string;
  public readonly id: string;
  public readonly name: string;

  constructor(
    private readonly input: ExportInputPreparer,
    private readonly exporter: Exporter,
    private readonly validator: ExportValidator
  ) {
    this.description = exporter.description ?? '';
    this.id = exporter.id;
    this.name = exporter.name;
  }

  // Public methods

  public async execute(plan: ExportPlan): Promise<ExportReceipt> {
    const receipt = { copied: 0, warnings: [...plan.warnings], skippedRoms: plan.skippedRoms };
    const backups: string[] = [];
    let completedFolders = 0;
    for (const folderExport of plan.folders) {
      try {
        await folderExport.destination.validateProtection();
        const result = await this.exporter.export(folderExport);
        receipt.copied += result.copied;
        receipt.warnings.push(...(result.warnings ?? []));
        backups.push(...(result.backups ?? []));
        completedFolders++;
      } catch (error) {
        if (error instanceof FolderExportError) {
          receipt.copied += error.receipt.copied;
          backups.push(...(error.receipt.backups ?? []));
        }
        if (completedFolders || receipt.copied || backups.length) {
          throw new Error(
            `Export stopped after ${receipt.copied} file(s) written and ${completedFolders} folder(s) completed. ` +
              `Failed folder: ${folderExport.folder}. Backups: ${backups.join(', ') || 'none'}. ${String(error)}`,
            { cause: error }
          );
        }
        throw error;
      }
    }
    return { ...receipt, ...(backups.length ? { backups } : {}) };
  }

  public plan(selection: ExportSelection, selections: Readonly<Record<string, string>>): ExportPlan {
    const { references, validation, destination, includeArtwork } = selection;
    const collisionPaths = new Set(validation.collisions.map((collision) => collision.path));
    if (Object.keys(selections).some((key) => !collisionPaths.has(key))) {
      throw new Error('Invalid export filename collision selection.');
    }
    const groups = new Map<string, RomExportEntry[]>();
    const warnings = [...validation.warnings];
    for (const [romPath, group] of references) {
      let selected = group.entries[0];
      if (group.entries.length > 1) {
        if (!Object.hasOwn(selections, romPath)) {
          throw new Error('Resolve all filename collisions before exporting.');
        }
        const choice = group.entries.find((entry) => entry.id === selections[romPath]);
        if (!choice) {
          throw new Error(`Invalid ROM selection for filename collision: ${romPath}`);
        }
        selected = choice;
        warnings.push(`Filename collision: ${romPath} (${group.entries.length - 1} ROMs skipped)`);
      }
      const games = groups.get(group.folder) ?? [];
      games.push(selected);
      groups.set(group.folder, games);
    }
    const folders = Array.from(groups, ([folder, entries]) => ({
      destination,
      folder,
      entries,
      includeArtwork
    }));
    for (const folderExport of folders) {
      this.validator.validateFolderExport(folderExport);
    }
    return { folders, warnings, skippedRoms: validation.skippedRoms };
  }

  public async prepare(options: ExportOptions): Promise<ExportSelection> {
    const { entries, destination } = await this.input.prepare(options);
    return {
      ...this.validator.validate(entries, options.overrides),
      destination,
      includeArtwork: options.includeArtwork
    };
  }

}
