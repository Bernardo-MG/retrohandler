import type { DatMatchingProgress } from '../../contracts/rom-validation';
import type { SystemDefinition } from '../../contracts/systems';
import type { DesktopApi } from '../../contracts/desktop-api';
import { ControllerState } from '../controllers/controller-state';
import type { SettingsSnapshot, AppSettings } from '../../contracts/settings/settings';
import type {
  LibraryBrowseQuery,
  LibraryEntry,
  GameGroup,
  LibrarySystemCounts
} from '../../contracts/library/library-browse';
import type {
  ReferenceCatalogues,
  ArtworkType,
  ArtworkCandidate
} from '../../contracts/metadata/rom-metadata';
import type { RomEnrichmentRequest } from '../../contracts/library/library-api';
import type { MetadataField, MetadataPatch } from '../../contracts/metadata/rom-metadata';
import { LibraryJob } from './library-job';
import { PreferencesController } from '../settings/PreferencesController';
import { RomDetailController } from './RomDetailController';

interface LibraryState {
  query: LibraryBrowseQuery;
  appliedQuery: LibraryBrowseQuery;
  rows: LibraryEntry[];
  total: number;
  systems: readonly SystemDefinition[];
  systemCounts: LibrarySystemCounts[];
  groups: GameGroup[];
  dats: Awaited<ReturnType<DesktopApi['listDatCatalogues']>>;
  coverageRevision: number;
  groupTitle: string;
  selected: string[];
  references: ReferenceCatalogues | null;
  error: string;
  notice: string;
  progress: string;
  matching: {
    name: string;
    progress: DatMatchingProgress | null;
    phase: 'matching' | 'cancelling' | 'refreshing';
  } | null;
  canCancel: boolean;
  busy: boolean;
  panel: 'settings' | 'export' | null;
}

export class LibraryController extends ControllerState<LibraryState> {

  public readonly preferences: PreferencesController;
  public readonly romDetail: RomDetailController;

  private readonly job = new LibraryJob();
  private active = false;
  private choosingFolder = false;
  private choosingLocation = false;
  private initialLoad: Promise<void> = Promise.resolve();

  constructor(
    private readonly api: Pick<
      DesktopApi,
      | 'applyRomMetadata'
      | 'assignDatSystem'
      | 'assignRomArtwork'
      | 'assignRomSystem'
      | 'cancelLibraryQuery'
      | 'cancelRomEnrichment'
      | 'cancelRomScan'
      | 'chooseDatFile'
      | 'chooseRomFolder'
      | 'createGameGroup'
      | 'enrichRomMetadata'
      | 'getLibraryStatistics'
      | 'getReferenceCatalogues'
      | 'getRomEntryPoints'
      | 'getRomDisks'
      | 'getRomValidationSummary'
      | 'validateCartridge'
      | 'validateDatCatalogue'
      | 'cancelDatMatching'
      | 'onDatMatchingProgress'
      | 'updateRomLaunchPaths'
      | 'chooseRomLaunchPaths'
      | 'getRomMetadata'
      | 'getSystemConfiguration'
      | 'importDatCatalogue'
      | 'listArtworkProviders'
      | 'listDatCatalogues'
      | 'listGameGroups'
      | 'listRomArtworks'
      | 'onRomEnrichmentProgress'
      | 'onLibraryQueryProgress'
      | 'onRomScanProgress'
      | 'queryLibrary'
      | 'removeDatCatalogue'
      | 'renameDatCatalogue'
      | 'removeGameGroup'
      | 'removeRomArtwork'
      | 'removeRoms'
      | 'renameGameGroup'
      | 'saveSettings'
      | 'scanRoms'
      | 'searchRomArtwork'
      | 'setGameGroup'
      | 'updateRomMetadata'
    >,
    initial: SettingsSnapshot
  ) {
    const query: LibraryBrowseQuery = {
      search: initial.settings.library.search,
      systemId: initial.settings.library.systemId,
      sort: initial.settings.library.sort,
      descending: initial.settings.library.descending,

      offset: 0,
      limit: 50
    };
    super({
      query,
      appliedQuery: query,
      rows: [],
      total: 0,
      systems: [],
      systemCounts: [],
      groups: [],
      dats: [],
      coverageRevision: 0,
      groupTitle: '',
      selected: [],
      references: null,
      error: initial.warning ?? '',
      notice: '',
      progress: '',
      matching: null,
      canCancel: false,
      busy: false,
      panel: null
    });
    this.romDetail = new RomDetailController(api);
    this.preferences = new PreferencesController(api, initial.settings, this.setError);
  }

  // Lifecycle hooks

  public subscribeProgress() {
    const subscriptions = [
      this.api.onLibraryQueryProgress(({ jobId, progress }) => {
        if (this.job.matches(jobId)) {
          this.setProgress(
            `${this.choosingFolder ? 'Step 4 of 5 · ' : ''}Loading releases… ${progress.processed} / ${progress.total} evaluated`
          );
        }
      }),
      this.api.onRomScanProgress(({ jobId, progress: p }) => {
        if (this.job.matches(jobId)) {
          this.setProgress(
            p.phase === 'registering'
              ? `Step 3 of 5 · Registering ${p.romsFound} releases…`
              : p.phase === 'preparing'
                ? `Step 2 of 5 · Preparing releases… ${p.romsFound} found`
                : `Step 1 of 5 · Discovering files… ${p.filesVisited} visited`
          );
        }
      }),
      this.api.onDatMatchingProgress(({ jobId, progress }) => {
        const { matching } = this.getSnapshot();
        if (matching && this.job.matches(jobId)) {
          this.update({ matching: { ...matching, progress } });
        }
      }),
      this.api.onRomEnrichmentProgress(({ jobId, progress: p }) => {
        if (this.job.matches(jobId)) {
          this.setProgress(
            `${p.processed} / ${p.total} releases; ${p.metadataUpdated} metadata updates; ${p.artworksAdded} artworks; ${p.errors} errors`
          );
        }
      })
    ];
    return () => subscriptions.forEach((unsubscribe) => unsubscribe());
  }

  // Event handlers

  public cancelLoad() {
    void this.job.cancel().catch(() => undefined);
  }

  public readonly changeFilters = (patch: Partial<Omit<LibraryBrowseQuery, 'offset' | 'limit'>>) =>
    this.update({ query: { ...this.getSnapshot().query, ...patch } });

  public readonly setError = (value: string) => this.update({ error: value });

  public readonly setGroupTitle = (value: string) => this.update({ groupTitle: value });

  public readonly setPanel = (value: 'settings' | 'export' | null) => {
    if (value === 'settings') {
      void this.run(async () => {
        await this.preferences.settled();
        this.update({ panel: value });
      });
    } else if (value === null && this.getSnapshot().panel === 'settings') {
      return this.run(async () => {
        this.update({ panel: null });
        await this.refresh(this.getSnapshot().appliedQuery);
      });
    } else {
      this.update({ panel: value });
    }
  };

  // Data loading

  public load(signal?: AbortSignal): Promise<void> {
    // StrictMode can restart the effect before the cancelled query has settled.
    const pending = this.initialLoad.then(async () => {
      if (!signal?.aborted) {
        await this.run(() => this.refresh(this.getSnapshot().query, signal), signal);
      }
    });
    this.initialLoad = pending;
    return pending;
  }

  private async refresh(next: LibraryBrowseQuery, signal?: AbortSignal) {
    this.setProgress(this.choosingFolder ? 'Step 4 of 5 · Loading releases…' : 'Loading library…');
    const id = crypto.randomUUID();
    const page = await this.executeJob(
      id,
      () => this.api.cancelLibraryQuery(id),
      () => this.api.queryLibrary(next, id)
    );
    if (signal?.aborted) {
      return;
    }
    this.setProgress(
      this.choosingFolder
        ? 'Step 5 of 5 · Refreshing library information…'
        : 'Refreshing library information…'
    );
    const [configuration, games, catalogues, refs, statistics] = await Promise.all([
      this.api.getSystemConfiguration(),
      this.api.listGameGroups(),
      this.api.listDatCatalogues(),
      this.api.getReferenceCatalogues(),
      this.api.getLibraryStatistics()
    ]);
    if (signal?.aborted) {
      return;
    }
    // Keep the catalogue list stable across ordinary library queries. Its identity
    // is a dependency of the assigned catalogue coverage view.
    const previousCatalogues = this.getSnapshot().dats;
    const cataloguesChanged =
      previousCatalogues.length !== catalogues.length ||
      catalogues.some((dat, index) => {
        const previous = previousCatalogues[index];
        return (
          dat.id !== previous.id ||
          dat.name !== previous.name ||
          dat.systemId !== previous.systemId ||
          dat.games !== previous.games ||
          dat.entries !== previous.entries
        );
      });
    this.update({
      rows: page.items,
      total: page.total,
      appliedQuery: next,
      selected: [],
      systems: configuration.catalogue.systems,
      systemCounts: statistics.systems,
      groups: games,
      dats: cataloguesChanged ? catalogues : previousCatalogues,
      references: refs
    });
  }

  // Public methods

  public actions() {
    const { appliedQuery, total } = this.getSnapshot();
    return {
      setPanel: this.setPanel,
      changeFilters: this.changeFilters,
      canPrevious: appliedQuery.offset > 0,
      canNext: appliedQuery.offset + appliedQuery.limit < total,
      changeMetadata: this.romDetail.changeMetadata,
      setError: this.setError,
      setGroupTitle: this.setGroupTitle,
      saveSettings: (value: AppSettings) => {
        const { appliedQuery } = this.getSnapshot();
        this.preferences.applyPreferences(value);
        const { search, systemId, sort, descending } = value.library;
        const next = {
          ...appliedQuery,
          search,
          systemId,
          sort,
          descending,

          status: null,
          offset: 0
        };
        this.update({ query: next });
        this.update({ panel: null });
        void this.run(() => this.refresh(next));
      },
      setView: (view: 'list' | 'grid') =>
        this.preferences.rememberLibrary({ ...this.preferences.getSnapshot().library, view }),
      rememberExport: this.preferences.rememberExport,
      selectSystem: (systemId: string | null) =>
        this.run(async () => {
          const next = { ...this.getSnapshot().appliedQuery, systemId, offset: 0 };
          await this.refresh(next);
          this.romDetail.close();
          this.update({ query: next });
          this.preferences.rememberLibrary({ ...this.preferences.getSnapshot().library, systemId });
        }),
      search: () =>
        this.run(async () => {
          const { query } = this.getSnapshot();
          await this.refresh({ ...query, offset: 0 });
          const { search, systemId, sort, descending } = query;
          this.preferences.rememberLibrary({
            ...this.preferences.getSnapshot().library,
            search,
            systemId,
            sort,
            descending
          });
        }),
      previous: () => {
        const { appliedQuery } = this.getSnapshot();
        if (appliedQuery.offset > 0) {
          return this.run(() =>
            this.refresh({ ...appliedQuery, offset: Math.max(0, appliedQuery.offset - appliedQuery.limit) })
          );
        }
      },
      next: () => {
        const { appliedQuery, total } = this.getSnapshot();
        if (appliedQuery.offset + appliedQuery.limit < total) {
          return this.run(() =>
            this.refresh({ ...appliedQuery, offset: appliedQuery.offset + appliedQuery.limit })
          );
        }
      },
      toggle: (id: string) =>
        this.setSelected((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id])),
      cancel: () => {
        void this.job.cancel().catch((reason) => this.setError(String(reason)));
      },
      scan: (system: string) => void this.scan(system),
      applyMetadata: (provider: string, candidate: string, fields: readonly MetadataField[]) =>
        this.romDetail.getSnapshot().detail
          ? this.updateDetail(() => this.romDetail.applyMetadata(provider, candidate, fields))
          : Promise.resolve(undefined),
      enrich: (request: RomEnrichmentRequest) =>
        void this.run(async () => {
          const id = crypto.randomUUID();
          const { detail } = this.romDetail.getSnapshot();
          const detailRevision = this.romDetail.generation;
          const result = await this.executeJob(
            id,
            () => this.api.cancelRomEnrichment(id),
            () => this.api.enrichRomMetadata(request, id)
          );
          this.setNotice(
            `${result.cancelled ? 'Cancelled' : 'Finished'}: ${result.processed} releases; ${result.metadataUpdated} metadata updates; ${result.artworksAdded} artworks; ${result.unresolved} unresolved; ${result.errors} errors.`
          );
          if (detail && detailRevision === this.romDetail.generation) {
            await this.romDetail.open(detail.romId);
          }
          await this.refresh(this.getSnapshot().appliedQuery);
        }),
      importDat: (systemId: string, confirmReplacement: () => boolean) =>
        void this.selectLocation(
          () => this.api.chooseDatFile(),
          (filename) =>
            this.mutate(async () => {
              const result = await this.api.importDatCatalogue(filename, systemId, false);
              if (!result && confirmReplacement()) {
                await this.api.importDatCatalogue(filename, systemId, true);
              }
            }, true)
        ),
      assignDatSystem: (id: number, systemId: string) =>
        void this.mutate(() => this.api.assignDatSystem(id, systemId), true),
      cancelMatching: () => void this.cancelMatching(),
      matchDat: (id: number) =>
        this.mutate(async () => {
          const name = this.getSnapshot().dats.find((dat) => dat.id === id)?.name ?? 'DAT catalogue';
          const jobId = crypto.randomUUID();
          this.update({ matching: { name, progress: null, phase: 'matching' } });
          const result = await this.executeJob(
            jobId,
            () => this.api.cancelDatMatching(jobId),
            () => this.api.validateDatCatalogue(id, jobId)
          );
          const matching = this.getSnapshot().matching!;
          this.update({ matching: { ...matching, phase: 'refreshing' } });
          this.setNotice(
            `${result.cancelled ? 'Cancelled: ' : ''}${result.verified} verified; ${result.ambiguous} ambiguous; ${result.noMatch} no match; ${result.skipped} skipped; ${result.errors} errors.`
          );
          if (result.firstError) {
            this.setError(result.firstError);
          }
        }, true),
      renameDat: (id: number, name: string) =>
        this.run(async () => {
          if (!(await this.api.renameDatCatalogue(id, name))) {
            throw new Error('DAT catalogue no longer exists.');
          }
          this.update({ dats: await this.api.listDatCatalogues() });
        }),
      removeDat: (id: number) => void this.mutate(() => this.api.removeDatCatalogue(id), true),
      remove: () =>
        void this.mutate(async () => {
          const { selected } = this.getSnapshot();
          await this.api.removeRoms(selected);
          this.romDetail.afterRemoval(selected);
        }, true),
      closeDetail: () => this.romDetail.close(),
      assignSystem: (id: string) =>
        void this.mutate(async () => {
          await this.api.assignRomSystem(id, this.getSnapshot().selected);
        }, true),
      createGroup: (title: string) =>
        void this.mutate(() => this.api.createGameGroup(title, this.getSnapshot().selected)),
      assignGroup: (id: number | null) =>
        void this.mutate(() => this.api.setGameGroup(id, this.getSnapshot().selected)),
      renameGroup: (id: number, title: string) => void this.mutate(() => this.api.renameGameGroup(id, title)),
      removeGroup: (id: number) => void this.mutate(() => this.api.removeGameGroup(id)),
      open: (id: string) => void this.run(() => this.romDetail.open(id)),
      validateCartridge: (romId: string, datId: number) =>
        this.updateDetail(async () => {
          if (this.romDetail.getSnapshot().detail?.romId !== romId) {
            throw new Error('Release selection changed.');
          }
          this.setProgress('Validating cartridge…');
          await this.api.validateCartridge(romId, datId);
        }, true),
      chooseLaunchPaths: (romId: string) => {
        if (this.active || this.romDetail.getSnapshot().detail?.romId !== romId) {
          return Promise.reject(new Error('Release selection is unavailable.'));
        }
        return this.api.chooseRomLaunchPaths(romId);
      },
      saveLaunchPaths: (...args: Parameters<DesktopApi['updateRomLaunchPaths']>) =>
        this.updateDetail(() => {
          if (this.romDetail.getSnapshot().detail?.romId !== args[0]) {
            throw new Error('Release selection changed.');
          }
          return this.api.updateRomLaunchPaths(...args);
        }, true),
      saveMetadata: (patch: MetadataPatch) => this.updateDetail(() => this.romDetail.save(patch)),
      findArtwork: (type: ArtworkType) => void this.run(() => this.romDetail.findArtwork(type)),
      assignArtwork: (candidate: ArtworkCandidate) =>
        void this.updateDetail(() => this.romDetail.assignArtwork(candidate)),
      removeArtwork: (type: ArtworkType) => void this.updateDetail(() => this.romDetail.removeArtwork(type))
    };
  }

  // Private methods

  private async selectLocation(
    choose: () => Promise<string | null>,
    action: (location: string) => Promise<unknown>
  ) {
    if (this.active || this.choosingFolder || this.choosingLocation) {
      return;
    }
    this.choosingLocation = true;
    try {
      const location = await choose();
      if (location) {
        await action(location);
      }
    } catch (reason) {
      this.setError(String(reason));
    } finally {
      this.choosingLocation = false;
    }
  }

  private async scan(system: string) {
    if (this.active || this.choosingFolder || this.choosingLocation) {
      return;
    }
    this.choosingFolder = true;
    try {
      const folder = await this.api.chooseRomFolder();
      if (!folder) {
        return;
      }
      await this.run(async () => {
        const id = crypto.randomUUID();
        this.setProgress('Step 1 of 5 · Discovering files…');
        const receipt = await this.executeJob(
          id,
          () => this.api.cancelRomScan(id),
          () => this.api.scanRoms(folder, system, id)
        );
        this.setNotice(`${receipt.roms.length} releases registered; ${receipt.warnings.length} warnings.`);
        this.setProgress('Refreshing library…');
        this.changeFilters({ systemId: system });
        await this.refresh({ ...this.getSnapshot().appliedQuery, systemId: system, offset: 0 });
      });
    } catch (reason) {
      this.setError(String(reason));
    } finally {
      this.choosingFolder = false;
    }
  }

  private async cancelMatching() {
    const { matching } = this.getSnapshot();
    if (!matching || matching.phase !== 'matching') {
      return;
    }
    this.update({ matching: { ...matching, phase: 'cancelling' } });
    try {
      if (await this.job.cancel()) {
        return;
      }
    } catch (reason) {
      this.setError(String(reason));
    }
    const current = this.getSnapshot().matching;
    if (current?.phase === 'cancelling') {
      this.update({ matching: { ...current, phase: 'matching' } });
    }
  }

  private async executeJob<T>(id: string, cancel: () => Promise<boolean>, action: () => Promise<T>) {
    this.setCanCancel(true);
    try {
      return await this.job.execute(id, cancel, action);
    } finally {
      this.update({ canCancel: false, progress: '' });
    }
  }

  private mutate(action: () => Promise<unknown>, affectsCoverage = false) {
    return this.run(
      async () => {
        await action();
        const { detail } = this.romDetail.getSnapshot();
        if (detail) {
          await this.romDetail.open(detail.romId);
        }
        await this.refresh({ ...this.getSnapshot().appliedQuery, offset: 0 });
      },
      undefined,
      affectsCoverage
    );
  }

  private async run(action: () => Promise<void>, signal?: AbortSignal, affectsCoverage = false) {
    if (this.active) {
      return;
    }
    this.active = true;
    this.update({ busy: true, error: '', notice: '' });
    try {
      await action();
      return true;
    } catch (reason) {
      if (!signal?.aborted) {
        this.setError(String(reason));
      }
    } finally {
      this.active = false;
      this.update({
        busy: false,
        canCancel: false,
        progress: '',
        matching: null,
        // A cancelled or failed matching job may already have committed results.
        ...(affectsCoverage ? { coverageRevision: this.getSnapshot().coverageRevision + 1 } : {})
      });
    }
  }

  private readonly setCanCancel = (value: boolean) => this.update({ canCancel: value });

  private readonly setNotice = (value: string) => this.update({ notice: value });

  private readonly setProgress = (value: string) => this.update({ progress: value });

  private setSelected(value: string[] | ((old: string[]) => string[])) {
    this.update({ selected: typeof value === 'function' ? value(this.getSnapshot().selected) : value });
  }

  private updateDetail(action: () => Promise<unknown>, affectsCoverage = false) {
    return this.run(
      async () => {
        const { detail } = this.romDetail.getSnapshot();
        if (detail) {
          const revision = this.romDetail.generation;
          await action();
          if (revision === this.romDetail.generation) {
            await this.romDetail.open(detail.romId);
          }
          await this.refresh(this.getSnapshot().appliedQuery);
        }
      },
      undefined,
      affectsCoverage
    );
  }

}
