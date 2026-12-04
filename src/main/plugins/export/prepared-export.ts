import type { ExportFile, ExportOptions, ExportPlan, ExportReceipt } from '../../../contracts/plugins/export';
import { FileOperationExecutor } from '../../components/file-operations/file-operation-executor';
import { FileWriter } from '../../components/filesystem/file-writer';
import { sha256 } from '../../utils/hashing';
import type { FileDestination } from '../../components/file-operations/file-destination';
import type { FileOperation } from '../../components/file-operations/file-operation';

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

/** A finalized preview and its corresponding executable operations. */
export class PreparedExport {
  private constructor(
    readonly destination: FileDestination,
    readonly plan: ExportPlan,
    readonly operations: readonly FileOperation[]
  ) {}

  /** Keep the preview in sync with the operations that execution will actually use. */
  public static fromEntries(
    exporterId: string,
    options: ExportOptions,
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
    const plan: Omit<ExportPlan, 'fingerprint'> = {
      destination: destination.root,
      files,
      systems: [...systems],
      warnings: [...warnings],
      conflicts,
      bytes,
      skippedRoms: totalRoms - references
    };
    return new PreparedExport(
      destination,
      { ...plan, fingerprint: this.calculateFingerprint(exporterId, plan, options, operations) },
      operations
    );
  }

  private static describeEntry(entry: ExportEntry, relativeDestination: string): ExportFile {
    if ('operation' in entry) {
      if ((entry as { kind: string }).kind === 'rom') {
        throw new Error(`ROM reference cannot be an export operation: ${relativeDestination}`);
      }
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

  public async execute(approvedFingerprint: string): Promise<ExportReceipt> {
    this.assertApprovedForExecution(approvedFingerprint);
    const executor = new FileOperationExecutor(this.destination, new FileWriter('retrohandler'));
    return executor.execute(this.operations);
  }

  public assertApprovedForExecution(approvedFingerprint: string): void {
    if (this.plan.fingerprint !== approvedFingerprint) {
      throw new Error('Export preview changed; preview again.');
    }
    if (this.plan.conflicts.length) {
      throw new Error('Resolve destination conflicts before export.');
    }
    if (!this.plan.files.some((file) => file.kind === 'rom')) {
      throw new Error('No exportable ROMs in preview.');
    }
  }

  /** Bind approval to the complete preview, selected exporter, inputs and ordered write versions. */
  private static calculateFingerprint(
    exporterId: string,
    plan: Omit<ExportPlan, 'fingerprint'>,
    options: ExportOptions,
    operations: readonly FileOperation[]
  ): string {
    const versions = operations.map(({ relativeDestination, previousHash, outputHash, maxBytes }) => ({
      relativeDestination,
      previousHash,
      outputHash,
      maxBytes
    }));
    return sha256(Buffer.from(JSON.stringify({ exporterId, options, plan, versions }), 'utf8'));
  }
}
