import type { DesktopApi } from '../../desktop-api';
import { ControllerState } from '../controllers/controller-state';
import type { SettingsSnapshot, AppSettings } from '../../contracts/settings';
import type { LibraryBrowseQuery, LibraryEntry, GameGroup } from '../../contracts/library-browse';
import type { DatCatalogueReceipt } from '../../contracts/identification';
import type {
  RomMetadataDetails,
  ReferenceCatalogues,
  ArtworkType,
  ArtworkCandidate
} from '../../contracts/rom-metadata';
import type { RomEnrichmentRequest } from '../../contracts/library-api';
import type { MetadataField } from '../../contracts/rom-metadata';
import { LibraryJob } from './library-job';
import { LibrarySelection, type RomDetailState } from './library-selection';

interface LibraryState {
  settings: AppSettings;
  query: LibraryBrowseQuery;
  rows: LibraryEntry[];
  total: number;
  systems: readonly { id: string; name: string }[];
  groups: GameGroup[];
  dats: DatCatalogueReceipt[];
  groupTitle: string;
  selected: string[];
  detailState: RomDetailState;
  references: ReferenceCatalogues | null;
  error: string;
  notice: string;
  progress: string;
  canCancel: boolean;
  busy: boolean;
  panel: 'settings' | 'export' | null;
}

export class LibraryController extends ControllerState<LibraryState> {
  private readonly job = new LibraryJob();
  private active = false;
  private detailRevision = 0;
  constructor(
    private readonly api: DesktopApi,
    initial: SettingsSnapshot
  ) {
    super({
      settings: initial.settings,
      query: {
        search: initial.settings.library.search,
        systemId: initial.settings.library.systemId,
        sort: initial.settings.library.sort,
        descending: initial.settings.library.descending,
        identification: initial.settings.library.identification,
        offset: 0,
        limit: 50
      },
      rows: [],
      total: 0,
      systems: [],
      groups: [],
      dats: [],
      groupTitle: '',
      selected: [],
      detailState: LibrarySelection.emptyDetail(),
      references: null,
      error: initial.warning ?? '',
      notice: '',
      progress: '',
      canCancel: false,
      busy: false,
      panel: null
    });
  }
  private readonly setSettings = (value: AppSettings) => this.update({ settings: value });
  public readonly setQuery = (value: LibraryBrowseQuery) => this.update({ query: value });
  public readonly setGroupTitle = (value: string) => this.update({ groupTitle: value });
  private setSelected(value: string[] | ((old: string[]) => string[])) {
    this.update({ selected: typeof value === 'function' ? value(this.getSnapshot().selected) : value });
  }
  private setDetailState(value: RomDetailState | ((old: RomDetailState) => RomDetailState)) {
    this.update({ detailState: typeof value === 'function' ? value(this.getSnapshot().detailState) : value });
  }
  public readonly setError = (value: string) => this.update({ error: value });
  private readonly setNotice = (value: string) => this.update({ notice: value });
  private readonly setProgress = (value: string) => this.update({ progress: value });
  private readonly setCanCancel = (value: boolean) => this.update({ canCancel: value });

  public readonly setPanel = (value: 'settings' | 'export' | null) => this.update({ panel: value });
  public readonly setDetail = (value: RomMetadataDetails | null) => {
    this.setDetailState((old) =>
      value ? LibrarySelection.withMetadata(old, value) : LibrarySelection.emptyDetail()
    );
  };
  public readonly rememberExport = (value: AppSettings['export']) => {
    void this.api
      .saveSettings({ export: value })
      .then((settings) => this.setSettings(settings))
      .catch((reason) => this.setError(String(reason)));
  };
  public load() {
    return this.run(() => this.refresh(this.getSnapshot().query));
  }
  public subscribeProgress() {
    const subscriptions = [
      this.api.onRomScanProgress(({ jobId, progress: p }) => {
        if (this.job.matches(jobId)) {
          this.setProgress(
            `${p.filesVisited} files visited; ${p.romsFound} releases; ${p.warnings} warnings`
          );
        }
      }),
      this.api.onInspectionProgress(({ jobId, progress: p }) => {
        if (this.job.matches(jobId)) {
          this.setProgress(`Inspected ${p.processed} / ${p.total} files`);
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
  private async executeJob<T>(id: string, cancel: () => Promise<boolean>, action: () => Promise<T>) {
    this.setCanCancel(true);
    try {
      return await this.job.execute(id, cancel, action);
    } finally {
      this.update({ canCancel: false, progress: '' });
    }
  }
  private async run(action: () => Promise<void>) {
    if (this.active) {
      return;
    }
    this.active = true;
    this.update({ busy: true, error: '', notice: '' });
    try {
      await action();
    } catch (reason) {
      this.setError(String(reason));
    } finally {
      this.active = false;
      this.update({ busy: false, canCancel: false, progress: '' });
    }
  }
  private async refresh(next: LibraryBrowseQuery) {
    const id = crypto.randomUUID();
    const page = await this.executeJob(
      id,
      () => this.api.cancelLibraryQuery(id),
      () => this.api.queryLibrary(next, id)
    );
    const [configuration, games, catalogues, refs] = await Promise.all([
      this.api.getSystemConfiguration(),
      this.api.listGameGroups(),
      this.api.listDatCatalogues(),
      this.api.getReferenceCatalogues()
    ]);
    this.update({
      rows: page.items,
      total: page.total,
      query: next,
      selected: [],
      systems: configuration.catalogue.systems,
      groups: games,
      dats: catalogues,
      references: refs
    });
  }
  private async open(id: string) {
    const revision = ++this.detailRevision;
    const [metadata, physical, identification, images] = await Promise.all([
      this.api.getRomMetadata(id),
      this.api.getRomFiles(id),
      this.api.getRomIdentification(id),
      this.api.listRomArtworks(id)
    ]);
    if (revision !== this.detailRevision) {
      return;
    }
    this.setDetailState({
      detail: metadata,
      files: physical,
      identity: identification,
      artworks: images,
      candidates: []
    });
  }
  private closeDetail() {
    this.detailRevision++;
    this.setDetailState(LibrarySelection.emptyDetail());
  }
  private mutate(action: () => Promise<unknown>) {
    return this.run(async () => {
      await action();
      await this.refresh({ ...this.getSnapshot().query, offset: 0 });
    });
  }
  private updateDetail(action: () => Promise<unknown>) {
    return this.run(async () => {
      const { detail } = this.getSnapshot().detailState;
      if (detail) {
        const revision = this.detailRevision;
        await action();
        if (revision === this.detailRevision) {
          await this.open(detail.romId);
        }
        await this.refresh(this.getSnapshot().query);
      }
    });
  }
  public actions() {
    const { query, selected, detailState } = this.getSnapshot();
    const { detail, candidates } = detailState;
    return {
      setPanel: this.setPanel,
      setQuery: this.setQuery,
      setDetail: this.setDetail,
      setError: this.setError,
      setGroupTitle: this.setGroupTitle,
      saveSettings: (value: AppSettings) => {
        this.setSettings(value);
        this.setPanel(null);
        void this.run(() => this.refresh(query));
      },
      rememberExport: this.rememberExport,
      search: () => void this.run(() => this.refresh({ ...query, offset: 0 })),
      page: (offset: number) => void this.run(() => this.refresh({ ...query, offset })),
      toggle: (id: string) =>
        this.setSelected((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id])),
      cancel: () => {
        void this.job.cancel().catch((reason) => this.setError(String(reason)));
      },
      scan: (system: string) =>
        void this.run(async () => {
          const folder = await this.api.chooseRomFolder();
          if (folder) {
            const id = crypto.randomUUID();
            const receipt = await this.executeJob(
              id,
              () => this.api.cancelRomScan(id),
              () => this.api.scanRoms(folder, system, id)
            );
            this.setNotice(
              `${receipt.roms.length} releases registered; ${receipt.warnings.length} warnings.`
            );
            await this.refresh({ ...query, systemId: system, offset: 0 });
          }
        }),
      inspect: (id: string) =>
        void this.updateDetail(async () => {
          const job = crypto.randomUUID();
          await this.executeJob(
            job,
            () => this.api.cancelInspection(job),
            () => this.api.inspectRom(id, job)
          );
        }),
      inspectSystem: (system: string) =>
        void this.mutate(async () => {
          const job = crypto.randomUUID();
          await this.executeJob(
            job,
            () => this.api.cancelInspection(job),
            () => this.api.inspectSystem(system, job)
          );
        }),
      applyMetadata: (provider: string, candidate: string, fields: readonly MetadataField[]) =>
        detail &&
        void this.updateDetail(() => this.api.applyRomMetadata(provider, detail.romId, candidate, fields)),
      enrich: (request: RomEnrichmentRequest) =>
        void this.run(async () => {
          const id = crypto.randomUUID();
          const result = await this.executeJob(
            id,
            () => this.api.cancelRomEnrichment(id),
            () => this.api.enrichRomMetadata(request, id)
          );
          this.setNotice(
            `${result.cancelled ? 'Cancelled' : 'Finished'}: ${result.processed} releases; ${result.metadataUpdated} metadata updates; ${result.artworksAdded} artworks; ${result.unresolved} unresolved; ${result.errors} errors.`
          );
          if (detail) {
            await this.open(detail.romId);
          }
          await this.refresh(query);
        }),
      importDat: () => void this.mutate(() => this.api.importDatCatalogue()),
      removeDat: (id: number) => void this.mutate(() => this.api.removeDatCatalogue(id)),
      remove: () =>
        void this.mutate(async () => {
          await this.api.removeRoms(selected);
          this.setDetailState((old) => LibrarySelection.afterRemoval(old, selected));
        }),
      closeDetail: () => this.closeDetail(),
      assignSystem: (id: string) =>
        void this.mutate(async () => {
          await this.api.assignRomSystem(id, selected);
          if (detail && selected.includes(detail.romId)) {
            await this.open(detail.romId);
          }
        }),
      createGroup: (title: string) => void this.mutate(() => this.api.createGameGroup(title, selected)),
      assignGroup: (id: number | null) => void this.mutate(() => this.api.setGameGroup(id, selected)),
      renameGroup: (id: number, title: string) => void this.mutate(() => this.api.renameGameGroup(id, title)),
      removeGroup: (id: number) => void this.mutate(() => this.api.removeGameGroup(id)),
      open: (id: string) => void this.run(() => this.open(id)),
      saveMetadata: () =>
        void this.updateDetail(() =>
          detail
            ? this.api.updateRomMetadata(detail.romId, {
                title: detail.title,
                version: detail.version,
                description: detail.description,
                releaseDate: detail.releaseDate,
                maxPlayers: detail.maxPlayers,
                genres: detail.genres,
                regions: detail.regions,
                languages: detail.languages,
                developers: detail.developers,
                publishers: detail.publishers
              })
            : Promise.resolve()
        ),
      relocate: (id: string, entry: string) =>
        void this.updateDetail(async () => {
          const folder = await this.api.chooseRomFolder();
          if (folder) {
            await this.api.relocateRom(id, folder, entry);
          }
        }),
      findArtwork: (type: ArtworkType) =>
        void this.run(async () => {
          if (detail) {
            const providers = await this.api.listArtworkProviders();
            const provider = providers.find((p) => p.artworkTypes.includes(type));
            if (!provider) {
              throw new Error('No provider supports this artwork type.');
            }
            const found = await this.api.searchRomArtwork(provider.id, {
              type,
              system: detail.systemId,
              query: detail.title
            });
            this.setDetailState((old) => LibrarySelection.withCandidates(old, detail, found));
          }
        }),
      assignArtwork: (candidate: ArtworkCandidate) =>
        void this.updateDetail(async () => {
          if (
            detail &&
            candidates.some((c) => c.type === candidate.type && c.filename === candidate.filename)
          ) {
            await this.api.assignRomArtwork(detail.romId, candidate.type, candidate.filename);
          }
        }),
      removeArtwork: (type: ArtworkType) =>
        detail && void this.updateDetail(() => this.api.removeRomArtwork(detail.romId, type))
    };
  }
}
