import type { ExportReceipt } from '../../../contracts/plugins/export';
import { FileOperationExecutor } from '../../components/file-operations/file-operation-executor';
import { FileWriter } from '../../components/filesystem/file-writer';
import type { FileDestination } from '../../components/file-operations/file-destination';
import type { FileOperation } from '../../components/file-operations/file-operation';

export interface ExportFile {
  source: string;
  relativeDestination: string;
  size: number;
  kind: 'rom' | 'artwork' | 'gamelist';
  action?: 'create' | 'update' | 'reuse';
}
export interface ExportPlan {
  destination: string;
  files: ExportFile[];
  systems: string[];
  warnings: string[];
  conflicts: string[];
  /** Output bytes for creates and updates, excluding ROM references, reused files and backups. */
  bytes: number;
  skippedRoms: number;
}
/** A reference, a planned write, or a destination that could not be planned. */
export type ExportEntry =
  | { kind: 'rom'; source: string; relativeDestination: string; size: number }
  | { kind: 'artwork' | 'gamelist'; operation: FileOperation }
  | {
      kind: 'artwork' | 'gamelist';
      source: string;
      relativeDestination: string;
      size: number;
      conflict: string;
    };

/** Internal preparation for one export, before any destination writes. */
export class PreparedExport {
  private constructor(
    readonly destination: FileDestination,
    readonly plan: ExportPlan,
    readonly operations: readonly FileOperation[]
  ) {}

  public static fromEntries(
    destination: FileDestination,
    entries: readonly ExportEntry[],
    systems: readonly string[],
    warnings: readonly string[],
    totalRoms: number
  ): PreparedExport {
    const files: ExportFile[] = [];
    const operations: FileOperation[] = [];
    const conflicts: string[] = [];
    const seenDestinations = new Set<string>();
    let bytes = 0;
    let references = 0;
    for (const entry of entries) {
      const relativeDestination =
        'operation' in entry ? entry.operation.relativeDestination : entry.relativeDestination;
      const key = destination.collisionKey(relativeDestination);
      if (seenDestinations.has(key)) {
        throw new Error(`Duplicate export destination: ${relativeDestination}`);
      }
      seenDestinations.add(key);
      files.push(this.describeEntry(entry, relativeDestination));
      if ('operation' in entry) {
        const operation = entry.operation;
        operations.push(operation);
        if (operation.action === 'create' || operation.action === 'update') {
          bytes += operation.size;
        }
      } else if ('conflict' in entry) {
        conflicts.push(`${relativeDestination}: ${entry.conflict}`);
      } else {
        references++;
      }
    }
    const plan: ExportPlan = {
      destination: destination.root,
      files,
      systems: [...systems],
      warnings: [...warnings],
      conflicts,
      bytes,
      skippedRoms: totalRoms - references
    };
    return new PreparedExport(destination, plan, operations);
  }

  private static describeEntry(entry: ExportEntry, relativeDestination: string): ExportFile {
    if (entry.kind === 'rom' && 'operation' in entry) {
      throw new Error(`ROM reference cannot be an export operation: ${relativeDestination}`);
    }
    if ('operation' in entry) {
      const { operation, kind } = entry;
      return {
        source: 'sourcePath' in operation.content ? operation.content.sourcePath : '',
        relativeDestination,
        size: operation.size,
        kind,
        action: operation.action
      };
    }
    if (!('conflict' in entry) && entry.kind !== 'rom') {
      throw new Error(`Export operation missing: ${relativeDestination}`);
    }
    const { kind, source, size } = entry;
    return { source, relativeDestination, size, kind };
  }

  public async execute(): Promise<ExportReceipt> {
    if (this.plan.conflicts.length) {
      throw new Error(`Resolve destination conflicts before export: ${this.plan.conflicts.slice(0, 40).join('; ')}`);
    }
    if (!this.plan.files.some((file) => file.kind === 'rom')) {
      throw new Error(`No exportable ROMs. ${this.plan.warnings.slice(0, 40).join('; ')}`.trim());
    }
    const executor = new FileOperationExecutor(this.destination, new FileWriter('retrohandler'));
    const receipt = await executor.execute(this.operations);
    return { ...receipt, warnings: this.plan.warnings, skippedRoms: this.plan.skippedRoms };
  }
}
