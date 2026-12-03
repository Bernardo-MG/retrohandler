import type { ExportOptions, ExportPlan } from '../../../contracts/plugins/export';
import type { ExportPreferences } from '../../../contracts/settings';
import type { DesktopApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';
import { normalizedOverrides, summarizePlan } from './export-model';

type ExportApi = Pick<DesktopApi, 'listSystems' | 'chooseExportFolder' | 'previewExport' | 'runExport'>;
interface ExportState extends ExportPreferences {
  exporterId: string;
  systems: string[];
  plan: ExportPlan | null;
  busy: boolean;
  error: string;
  done: string;
  completed: { plan: ExportPlan; backups: string[] } | null;
}

export class ExportController extends ControllerState<ExportState> {
  private source: string | null;
  private collectionRevision = 0;
  private systemsRequest = 0;
  private approved: { exporterId: string; options: ExportOptions } | null = null;

  constructor(
    private readonly api: ExportApi,
    source: string | null,
    preferences: ExportPreferences
  ) {
    super({
      ...preferences,
      exporterId: preferences.exporterId ?? '',
      systems: [],
      plan: null,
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
      this.approved = null;
      this.update({ plan: null, systems: [], completed: null, done: '', error: '' });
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
      this.approved = null;
      this.update({
        exporterId,
        // Existing preferences without an exporter ID belong to the initial selection.
        overrides: state.exporterId ? {} : state.overrides,
        plan: null,
        completed: null,
        done: '',
        error: ''
      });
    }
  };

  public readonly changeArtwork = (includeArtwork: boolean): void => {
    if (!this.getSnapshot().busy) {
      this.approved = null;
      this.update({ includeArtwork, plan: null, completed: null, done: '', error: '' });
    }
  };

  public readonly changeMapping = (system: string, value: string): void => {
    const { busy, overrides } = this.getSnapshot();
    if (!busy) {
      this.approved = null;
      this.update({
        overrides: { ...overrides, [system]: value.toLowerCase() },
        plan: null,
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
        this.approved = null;
        this.update({ destination, plan: null, done: '', completed: null });
      }
    });

  public requestPreview(source: string | null, exporterId = this.getSnapshot().exporterId): Promise<void> {
    if (source !== this.source || exporterId !== this.getSnapshot().exporterId) {
      return Promise.resolve();
    }
    return this.execute(async (revision) => {
      this.approved = null;
      this.update({ done: '', completed: null, plan: null });
      if (!exporterId) {
        throw new Error('Choose an exporter.');
      }
      const options = this.options(source);
      const plan = await this.api.previewExport(exporterId, options);
      if (revision === this.collectionRevision) {
        this.approved = { exporterId, options };
        this.update({ plan });
      }
    });
  }

  public run(source: string | null, exporterId = this.getSnapshot().exporterId): Promise<void> | undefined {
    const { plan } = this.getSnapshot();
    const approved = this.approved;
    if (
      !exporterId ||
      !plan ||
      !approved ||
      source !== this.source ||
      approved.options.source !== source ||
      exporterId !== this.getSnapshot().exporterId ||
      approved.exporterId !== exporterId ||
      !summarizePlan(plan).canGenerate
    ) {
      return;
    }
    return this.execute(async (revision) => {
      const receipt = await this.api.runExport(exporterId, approved.options, plan.fingerprint);
      if (revision === this.collectionRevision) {
        this.approved = null;
        const { reused } = summarizePlan(plan);
        this.update({
          done: `Configuration generated: ${receipt.copied} files written, ${reused} reused, ${plan.skippedRoms} ROMs skipped. No ROMs were copied.`,
          completed: { plan, backups: receipt.backups ?? [] },
          plan: null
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
        this.approved = null;
        this.update({ plan: null, error: String(reason) });
      }
    } finally {
      this.update({ busy: false });
    }
  }
}
