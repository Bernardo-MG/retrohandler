import type { ExportFile, ExportOptions, ExportPlan } from '../../../contracts/plugins/export';
import { sha256 } from '../../utils/hashing';
import type { FileDestination } from '../../components/file-operations/file-destination';
import type { ExportDraft } from '../capabilities/export-draft';
import type { FileOperation } from '../../components/file-operations/file-operation';

/** A finalized preview and its corresponding executable operations. */
export class PreparedExport {
  private constructor(
    readonly destination: FileDestination,
    readonly plan: ExportPlan,
    readonly operations: readonly FileOperation[]
  ) {}

  /** Keep the preview in sync with the operations that execution will actually use. */
  public static fromDraft(
    exporterId: string,
    draft: ExportDraft,
    options: ExportOptions,
    destination: FileDestination
  ): PreparedExport {
    const files: ExportFile[] = [];
    const operations: FileOperation[] = [];
    const conflicts: string[] = [];
    const seenDestinations = new Set<string>();
    let bytes = 0;
    for (const entry of draft.entries) {
      const relativeDestination =
        'operation' in entry ? entry.operation.relativeDestination : entry.relativeDestination;
      const key = destination.collisionKey(relativeDestination);
      if (seenDestinations.has(key)) {
        throw new Error(`Duplicate export destination: ${relativeDestination}`);
      }
      seenDestinations.add(key);
      if ('operation' in entry) {
        if ((entry as { kind: string }).kind === 'rom') {
          throw new Error(`ROM reference cannot be an export operation: ${relativeDestination}`);
        }
        const operation = entry.operation;
        files.push({
          source: 'sourcePath' in operation.content ? operation.content.sourcePath : '',
          relativeDestination,
          size: operation.size,
          kind: entry.kind,
          action: operation.action
        });
        operations.push(operation);
        // Preserve the existing artwork byte statistic until the statistics review.
        if (entry.kind === 'artwork' && operation.action === 'create') {
          bytes += operation.size;
        }
      } else {
        const { kind, source, size } = entry;
        files.push({ source, relativeDestination, size, kind });
        if ('conflict' in entry) {
          conflicts.push(`${relativeDestination}: ${entry.conflict}`);
        } else if (kind !== 'rom') {
          throw new Error(`Export operation missing: ${relativeDestination}`);
        }
      }
    }
    const plan = {
      destination: destination.root,
      files,
      systems: [...draft.systems],
      warnings: [...draft.warnings],
      conflicts,
      bytes,
      skippedRoms: draft.skippedRoms
    };
    return new PreparedExport(
      destination,
      { ...plan, fingerprint: this.calculateFingerprint(exporterId, plan, options, operations) },
      operations
    );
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

  private static operationVersion(operation: FileOperation): [string, string | null, string] {
    return [operation.relativeDestination, operation.previousHash, operation.outputHash];
  }

  /** Bind approval to the selected exporter, preview inputs and operation order. */
  private static calculateFingerprint(
    exporterId: string,
    plan: Omit<ExportPlan, 'fingerprint'>,
    options: ExportOptions,
    operations: readonly FileOperation[]
  ): string {
    const { destination, files, warnings, conflicts } = plan;
    const versions = operations.map(this.operationVersion);
    return sha256(
      Buffer.from(
        JSON.stringify({
          exporterId,
          destination,
          files,
          warnings,
          conflicts,
          options,
          versions
        }),
        'utf8'
      )
    );
  }
}
