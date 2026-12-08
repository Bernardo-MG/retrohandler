import type { ExportOptions, ExportReceipt, ExportReview } from '../../../contracts/plugins/export';
import type { ExportPreferences } from '../../../contracts/settings';
import type { DesktopApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';
import { normalizedOverrides } from './export-model';

type ExportApi = Pick<
  DesktopApi,
  'listSystems' | 'chooseExportFolder' | 'prepareExport' | 'runExport' | 'discardExport'
>;
interface ExportState extends ExportPreferences {
  exporterId: string;
  systems: string[];
  busy: boolean;
  error: string;
  done: string;
  review: ExportReview | null;
  collisionSelections: Record<string, string>;
  completed: (ExportReceipt & { destination: string }) | null;
}

export class ExportController extends ControllerState<ExportState> {
  private systemId: string | null;
  private selectionRevision = 0;
  private systemsRequest = 0;

  constructor(
    private readonly api: ExportApi,
    systemId: string | null,
    preferences: ExportPreferences
  ) {
    super({
      ...preferences,
      exporterId: preferences.exporterId ?? '',
      systems: [],
      busy: false,
      error: '',
      done: '',
      review: null,
      collisionSelections: {},
      completed: null
    });
    this.systemId = systemId;
  }

  public async loadSystems(systemId: string | null, signal: AbortSignal): Promise<void> {
    if (systemId !== this.systemId) {
      this.systemId = systemId;
      this.selectionRevision++;
      this.discardPreparation();
      this.update({
        systems: [],
        completed: null,
        done: '',
        error: ''
      });
    }
    const request = ++this.systemsRequest;
    try {
      const rows = await this.api.listSystems();
      if (!signal.aborted && request === this.systemsRequest && systemId === this.systemId) {
        this.update({
          systems: rows.filter((row) => systemId === null || row.systemId === systemId).map((row) => row.systemId)
        });
      }
    } catch (reason) {
      if (!signal.aborted && request === this.systemsRequest && systemId === this.systemId) {
        this.update({ error: String(reason) });
      }
    }
  }

  public readonly selectExporter = (exporterId: string): void => {
    const state = this.getSnapshot();
    if (!state.busy && exporterId !== state.exporterId) {
      this.discardPreparation();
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
      this.discardPreparation();
      this.update({
        includeArtwork,
        completed: null,
        done: '',
        error: ''
      });
    }
  };

  public readonly changeMapping = (system: string, value: string): void => {
    const { busy, overrides } = this.getSnapshot();
    if (!busy) {
      this.discardPreparation();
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
      if (destination && revision === this.selectionRevision) {
        this.discardPreparation();
        this.update({
          destination,
          done: '',
          completed: null
        });
      }
    });

  public readonly discardPreparation = (): void => {
    const { review } = this.getSnapshot();
    if (review) {
      this.update({ review: null, collisionSelections: {} });
      // A newer preparation also supersedes any review that could not be discarded.
      void this.api.discardExport(review.preparationId).catch(() => undefined);
    }
  };

  public readonly dispose = (): void => {
    this.selectionRevision++;
    this.discardPreparation();
  };

  public readonly selectCollisionRom = (path: string, id: string): void => {
    const { busy, review, collisionSelections } = this.getSnapshot();
    const collision = review?.collisions.find((item) => item.path === path);
    if (!busy && collision && (id === '' || collision.candidates.some((candidate) => candidate.id === id))) {
      this.update({ collisionSelections: { ...collisionSelections, [path]: id }, error: '' });
    }
  };

  public run(systemId: string | null, exporterId = this.getSnapshot().exporterId): Promise<void> | undefined {
    if (systemId !== this.systemId || exporterId !== this.getSnapshot().exporterId) {
      return;
    }
    return this.execute(async (revision) => {
      this.update({ done: '', completed: null });
      if (!exporterId) {
        throw new Error('Choose an exporter.');
      }
      const options = this.options(systemId);
      let { review } = this.getSnapshot();
      if (!review) {
        review = await this.api.prepareExport(exporterId, options);
        if (revision !== this.selectionRevision) {
          await this.api.discardExport(review.preparationId);
          return;
        }
        if (review.collisions.length) {
          this.update({ review, collisionSelections: {} });
          return;
        }
      }
      const { collisionSelections } = this.getSnapshot();
      if (review.collisions.some((collision) => !collisionSelections[collision.path])) {
        throw new Error('Resolve all filename collisions before exporting.');
      }
      this.update({ review: null, collisionSelections: {} });
      const receipt = await this.api.runExport(review.preparationId, collisionSelections);
      if (revision === this.selectionRevision) {
        this.update({
          done: `Configuration generated: ${receipt.copied} files written, ${receipt.skippedRoms ?? 0} ROMs skipped. No ROMs were copied.`,
          completed: { ...receipt, destination: options.destination }
        });
      }
    });
  }

  private options(systemId: string | null): ExportOptions {
    const { destination, includeArtwork, overrides } = this.getSnapshot();
    return {
      systemId,
      destination,
      includeArtwork,
      overrides: normalizedOverrides(overrides)
    };
  }

  private async execute(operation: (revision: number) => Promise<void>): Promise<void> {
    if (this.getSnapshot().busy) {
      return;
    }
    const revision = this.selectionRevision;
    this.update({ busy: true, error: '' });
    try {
      await operation(revision);
    } catch (reason) {
      if (revision === this.selectionRevision) {
        this.update({ error: String(reason) });
      }
    } finally {
      this.update({ busy: false });
    }
  }
}
