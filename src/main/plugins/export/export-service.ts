import type { ExportOptions, ExportReceipt } from '../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../shared';
import type { FileDestination } from '../../components/file-operations/file-destination';
import {
  SystemExportError,
  type Exporter,
  type ExportValidator,
  type SystemExport
} from '../capabilities';
import type { ExportInputPreparer } from './export-input-preparer';

export type ExportSelection = ReturnType<ExportValidator['validate']> & {
  readonly destination: FileDestination;
  readonly includeArtwork: boolean;
};

export interface ExportPlan {
  readonly systems: readonly SystemExport[];
  readonly warnings: readonly string[];
  readonly skippedRoms: number;
}

/** Coordinate validation, selection and sequential single-system exports. */
export class ExportService {
  public readonly id: string;
  public readonly name: string;

  constructor(
    private readonly input: ExportInputPreparer,
    private readonly exporter: Exporter,
    private readonly validator: ExportValidator
  ) {
    this.id = exporter.id;
    this.name = exporter.name;
  }

  public async prepare(options: ExportOptions): Promise<ExportSelection> {
    const { entries, destination } = await this.input.prepare(options);
    return {
      ...this.validator.validate(entries, options.overrides),
      destination,
      includeArtwork: options.includeArtwork
    };
  }

  public plan(selection: ExportSelection, selections: Readonly<Record<string, string>>): ExportPlan {
    const { references, validation, destination, includeArtwork } = selection;
    const collisionPaths = new Set(validation.collisions.map((collision) => collision.path));
    if (Object.keys(selections).some((key) => !collisionPaths.has(key))) {
      throw new Error('Invalid export filename collision selection.');
    }
    const groups = new Map<string, LibraryEntry[]>();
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
      const games = groups.get(group.systemId) ?? [];
      games.push(selected);
      groups.set(group.systemId, games);
    }
    const systems = Array.from(groups, ([systemId, entries]) => ({
      destination,
      systemId,
      entries,
      includeArtwork
    }));
    for (const system of systems) {
      this.validator.validateSystem(system);
    }
    return { systems, warnings, skippedRoms: validation.skippedRoms };
  }

  public async execute(plan: ExportPlan): Promise<ExportReceipt> {
    const receipt = { copied: 0, warnings: [...plan.warnings], skippedRoms: plan.skippedRoms };
    const backups: string[] = [];
    let completedSystems = 0;
    for (const system of plan.systems) {
      try {
        await system.destination.validateProtection();
        const result = await this.exporter.export(system);
        receipt.copied += result.copied;
        receipt.warnings.push(...(result.warnings ?? []));
        backups.push(...(result.backups ?? []));
        completedSystems++;
      } catch (error) {
        if (error instanceof SystemExportError) {
          receipt.copied += error.receipt.copied;
          backups.push(...(error.receipt.backups ?? []));
        }
        if (completedSystems || receipt.copied || backups.length) {
          throw new Error(
            `Export stopped after ${receipt.copied} file(s) written and ${completedSystems} system(s) completed. ` +
              `Failed system: ${system.systemId}. Backups: ${backups.join(', ') || 'none'}. ${String(error)}`,
            { cause: error }
          );
        }
        throw error;
      }
    }
    return { ...receipt, ...(backups.length ? { backups } : {}) };
  }
}
