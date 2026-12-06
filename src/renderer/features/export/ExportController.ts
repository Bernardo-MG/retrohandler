import type { ExportOptions, ExportReceipt } from '../../../contracts/plugins/export';
import type { ExportPreferences } from '../../../contracts/settings';
import type { DesktopApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';
import { normalizedOverrides } from './export-model';

type ExportApi = Pick<DesktopApi, 'listSystems' | 'chooseExportFolder' | 'runExport'>;
interface ExportState extends ExportPreferences {
  exporterId: string;
  systems: string[];
  busy: boolean;
  error: string;
  done: string;
  completed: (ExportReceipt & { destination: string }) | null;
}

export class ExportController extends ControllerState<ExportState> {
  private source: string | null;
  private collectionRevision = 0;
  private systemsRequest = 0;

  constructor(
    private readonly api: ExportApi,
    source: string | null,
    preferences: ExportPreferences
  ) {
    super({
      ...preferences,
      exporterId: preferences.exporterId ?? '',
      systems: [],
      busy: false,
      error: '',
      done: '',
      completed: null
    });
    this.source = source;
  }

  public async loadSystems(source: string | null, signal: AbortSignal): Promise<void> {
    if (source !== this.source) {
      this.source = source;
      this.collectionRevision++;
      this.update({ systems: [], completed: null, done: '', error: '' });
    }
    const request = ++this.systemsRequest;
    try {
      const rows = await this.api.listSystems(source);
      if (!signal.aborted && request === this.systemsRequest && source === this.source) {
        this.update({ systems: rows.map((row) => row.system) });
      }
    } catch (reason) {
      if (!signal.aborted && request === this.systemsRequest && source === this.source) {
        this.update({ error: String(reason) });
      }
    }
  }

  public readonly selectExporter = (exporterId: string): void => {
    const state = this.getSnapshot();
    if (!state.busy && exporterId !== state.exporterId) {
      this.update({
        exporterId,
        // Existing preferences without an exporter ID belong to the initial selection.
        overrides: state.exporterId ? {} : state.overrides,
        completed: null,
        done: '',
        error: ''
      });
    }
  };

  public readonly changeArtwork = (includeArtwork: boolean): void => {
    if (!this.getSnapshot().busy) {
      this.update({ includeArtwork, completed: null, done: '', error: '' });
    }
  };

  public readonly changeMapping = (system: string, value: string): void => {
    const { busy, overrides } = this.getSnapshot();
    if (!busy) {
      this.update({
        overrides: { ...overrides, [system]: value.toLowerCase() },
        completed: null,
        done: '',
        error: ''
      });
    }
  };

  public readonly choose = (): Promise<void> =>
    this.execute(async (revision) => {
      const destination = await this.api.chooseExportFolder();
      if (destination && revision === this.collectionRevision) {
        this.update({ destination, done: '', completed: null });
      }
    });

  public run(source: string | null, exporterId = this.getSnapshot().exporterId): Promise<void> | undefined {
    if (source !== this.source || exporterId !== this.getSnapshot().exporterId) {
      return;
    }
    return this.execute(async (revision) => {
      this.update({ done: '', completed: null });
      if (!exporterId) {
        throw new Error('Choose an exporter.');
      }
      const options = this.options(source);
      const receipt = await this.api.runExport(exporterId, options);
      if (revision === this.collectionRevision) {
        this.update({
          done: `Configuration generated: ${receipt.copied} files written, ${receipt.skippedRoms ?? 0} ROMs skipped. No ROMs were copied.`,
          completed: { ...receipt, destination: options.destination }
        });
      }
    });
  }

  private options(source: string | null): ExportOptions {
    const { destination, includeArtwork, overrides } = this.getSnapshot();
    return { source, destination, includeArtwork, overrides: normalizedOverrides(overrides) };
  }

  private async execute(operation: (revision: number) => Promise<void>): Promise<void> {
    if (this.getSnapshot().busy) {
      return;
    }
    const revision = this.collectionRevision;
    this.update({ busy: true, error: '' });
    try {
      await operation(revision);
    } catch (reason) {
      if (revision === this.collectionRevision) {
        this.update({ error: String(reason) });
      }
    } finally {
      this.update({ busy: false });
    }
  }
}
