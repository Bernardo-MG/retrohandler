import type { ExportOptions, ExportReceipt, ExportReview, ExporterApi } from '../../contracts/plugins/export';
import type { ExportPreferences } from '../../contracts/settings/settings';
import type { LibraryApi } from '../../contracts/library/library-api';
import { ControllerState } from '../controllers/controller-state';
import { normalizedOverrides } from './export-model';

type ExportApi = ExporterApi & Pick<LibraryApi, 'getLibraryStatistics'>;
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

  private selectionRevision = 0;
  private choosingDestination = false;
  private systemId: string | null;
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

  // Lifecycle hooks

  public readonly dispose = (): void => {
    this.selectionRevision++;
    this.discardPreparation();
  };

  // Event handlers

  public readonly changeArtwork = (includeArtwork: boolean): void => {
    if (!this.getSnapshot().busy) {
      this.changeOptions({ includeArtwork });
    }
  };

  public readonly changeMapping = (system: string, value: string): void => {
    const { busy, overrides } = this.getSnapshot();
    if (!busy) {
      this.changeOptions({ overrides: { ...overrides, [system]: value } });
    }
  };

  public readonly choose = async (): Promise<void> => {
    if (this.getSnapshot().busy || this.choosingDestination) {
      return;
    }
    this.choosingDestination = true;
    const revision = this.selectionRevision;
    try {
      const destination = await this.api.chooseExportFolder();
      if (destination && revision === this.selectionRevision) {
        this.changeOptions({ destination });
      }
    } catch (reason) {
      if (revision === this.selectionRevision) {
        this.update({ error: String(reason) });
      }
    } finally {
      this.choosingDestination = false;
    }
  };

  public readonly discardPreparation = (): void => {
    const { review } = this.getSnapshot();
    if (review) {
      this.invalidatePreparation({});
    }
  };

  public readonly selectCollisionRom = (path: string, id: string): void => {
    const { busy, review, collisionSelections } = this.getSnapshot();
    const collision = review?.collisions.find((item) => item.path === path);
    if (!busy && collision && (id === '' || collision.candidates.some((candidate) => candidate.id === id))) {
      this.update({ collisionSelections: { ...collisionSelections, [path]: id }, error: '' });
    }
  };

  public readonly selectExporter = (exporterId: string): void => {
    const state = this.getSnapshot();
    if (!state.busy && exporterId !== state.exporterId) {
      this.changeOptions({
        exporterId,
        // Existing preferences without an exporter ID belong to the initial selection.
        overrides: state.exporterId ? {} : state.overrides
      });
    }
  };

  // Data loading

  public async loadSystems(systemId: string | null, signal: AbortSignal): Promise<void> {
    if (systemId !== this.systemId) {
      this.systemId = systemId;
      this.selectionRevision++;
      this.changeOptions({ systems: [] });
    }
    const request = ++this.systemsRequest;
    const active = () => !signal.aborted && request === this.systemsRequest && systemId === this.systemId;
    try {
      const { systems: rows } = await this.api.getLibraryStatistics();
      if (active()) {
        this.update({
          systems: rows
            .filter((row) => systemId === null || row.systemId === systemId)
            .map((row) => row.systemId)
        });
      }
    } catch (reason) {
      if (active()) {
        this.update({ error: String(reason) });
      }
    }
  }

  // Public methods

  public canExport(configurationReady: boolean): boolean {
    const { busy, destination, review, collisionSelections } = this.getSnapshot();
    return (
      configurationReady &&
      !busy &&
      !!destination &&
      !review?.collisions.some((collision) => !collisionSelections[collision.path])
    );
  }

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

  // Private methods

  private changeOptions(
    patch: Partial<
      Pick<ExportState, 'systems' | 'exporterId' | 'destination' | 'includeArtwork' | 'overrides'>
    >
  ): void {
    this.invalidatePreparation({ ...patch, completed: null, done: '', error: '' });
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

  private invalidatePreparation(patch: Partial<ExportState>): void {
    const { review } = this.getSnapshot();
    this.update({ ...patch, review: null, collisionSelections: {} });
    if (review) {
      // A newer preparation also supersedes any review that could not be discarded.
      void this.api.discardExport(review.preparationId).catch(() => undefined);
    }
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

}
