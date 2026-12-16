import type { ExportOptions, ExportReceipt } from '../../../contracts/plugins/export';
import type { CollectionExportEntry } from '../../contracts/collection-export';
import type { LibraryEntry } from '../../../shared';
import type { FileDestination } from '../../components/file-operations/file-destination';
import { FolderExportError, type Exporter, type ExportValidator, type FolderExport } from '../capabilities';
import type { ExportInputPreparer } from './export-input-preparer';

export type ExportSelection<T = LibraryEntry> = ReturnType<ExportValidator<T>['validate']> & {
  readonly destination: FileDestination;
  readonly includeArtwork: boolean;
};

interface ExportPlan<T> {
  readonly folders: readonly FolderExport<T>[];
  readonly warnings: readonly string[];
  readonly skippedRoms: number;
}

/** Coordinate validation, selection and sequential single-folder exports. */
export class ExportService<T extends LibraryEntry | CollectionExportEntry = LibraryEntry> {
  public readonly id: string;
  public readonly name: string;

  constructor(
    private readonly input: ExportInputPreparer<T>,
    private readonly exporter: Exporter<NoInfer<T>>,
    private readonly validator: ExportValidator<NoInfer<T>>
  ) {
    this.id = exporter.id;
    this.name = exporter.name;
  }

  public async prepare(options: ExportOptions): Promise<ExportSelection<T>> {
    const { entries, destination } = await this.input.prepare(options);
    return {
      ...this.validator.validate(entries, options.overrides),
      destination,
      includeArtwork: options.includeArtwork
    };
  }

  public plan(selection: ExportSelection<T>, selections: Readonly<Record<string, string>>): ExportPlan<T> {
    const { references, validation, destination, includeArtwork } = selection;
    const collisionPaths = new Set(validation.collisions.map((collision) => collision.path));
    if (Object.keys(selections).some((key) => !collisionPaths.has(key))) {
      throw new Error('Invalid export filename collision selection.');
    }
    const groups = new Map<string, T[]>();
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

  public async execute(plan: ExportPlan<T>): Promise<ExportReceipt> {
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
}
