import { randomUUID } from 'node:crypto';
import type { ExportOptions, ExportReview, ExportReceipt } from '../../contracts/plugins/export';
import type { RegistryView } from '../components/registry';
import type { ExportService, ExportSelection } from '.';

/** Own the captured export selection and consume it at most once. */
export class ExportWorkflowService {

  private pending: { id: string; selection: ExportSelection; service: ExportService } | null = null;

  constructor(private readonly exporters: RegistryView<ExportService>) {}

  // Public methods

  public discard(id: string): void {
    if (this.pending?.id === id) {
      this.pending = null;
    }
  }

  public listExporters() {
    return this.exporters.identities();
  }

  public async prepare(exporterId: string, options: ExportOptions): Promise<ExportReview> {
    const service = this.exporters.require(exporterId, `Unknown exporter: ${exporterId}.`);
    this.pending = null;
    const selection = await service.prepare(options);
    const id = randomUUID();
    this.pending = { id, selection, service };
    return { ...selection.validation, preparationId: id };
  }

  public async run(id: string, selections: Readonly<Record<string, string>>): Promise<ExportReceipt> {
    const pending = this.pending;
    if (!pending || pending.id !== id) {
      throw new Error('Export preparation is missing or no longer active. Start the export again.');
    }
    this.pending = null;
    return pending.service.execute(pending.service.plan(pending.selection, selections));
  }

}
