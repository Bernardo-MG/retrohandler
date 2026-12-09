import type { LibraryEntry } from '../../../shared';
import type { RomTarget } from '../../../contracts/library';
import type { GameMetadataInput } from '../../../contracts/metadata';
import type { MetadataCandidate } from '../../../contracts/plugins/metadata';
import type {
  CatalogueProgress,
  MetadataCatalogueStatus
} from '../../../contracts/plugins/metadata-catalogue';
import type { CoverChoice } from '../../../contracts/plugins/artwork';
import type { MetadataPreferences } from '../../../contracts/settings';
import type { MetadataApi } from '../../../desktop-api';
import { detectRomRegion } from '../../../rom/rom-region';
import { ControllerState } from '../../controllers/controller-state';
import { cleanTitle, initialMetadata, manualMetadata, type MetadataField } from './metadata-model';

interface CatalogueAvailability {
  providerId: string;
  status: MetadataCatalogueStatus | null;
  error: string;
}

interface MetadataState {
  metadataProviderId: string;
  artworkProviderId: string;
  showArtworkSearch: boolean;
  form: GameMetadataInput;
  systemOverride: string;
  query: string;
  results: MetadataCandidate[];
  catalogueMessage: string;
  catalogueAvailability: CatalogueAvailability | null;
  coverQuery: string;
  covers: CoverChoice[];
  catalogueUpdating: boolean;
  catalogueProgress: string;
  busy: boolean;
  error: string;
  notice: string;
}

export class MetadataController extends ControllerState<MetadataState> {
  private catalogueStatusGeneration = 0;
  private activeCatalogueJobId: string | null = null;
  private entryIdentity: RomTarget;

  constructor(
    private readonly api: MetadataApi,
    entry: LibraryEntry,
    preferences: MetadataPreferences
  ) {
    super({
      metadataProviderId: preferences.startWith === 'manual' ? '' : preferences.startWith,
      artworkProviderId: preferences.artwork === 'saved-only' ? '' : preferences.artwork,
      showArtworkSearch: preferences.artwork !== 'saved-only',
      form: initialMetadata(entry),
      systemOverride: entry.metadata?.systemOverride ?? '',
      query: cleanTitle(entry),
      results: [],
      catalogueMessage: '',
      catalogueAvailability: null,
      coverQuery: cleanTitle(entry),
      covers: [],
      catalogueUpdating: false,
      catalogueProgress: '',
      busy: false,
      error: '',
      notice: ''
    });
    this.entryIdentity = { romId: entry.id };
  }

  public resetForNewGame(entry: LibraryEntry): void {
    if (entry.id === this.entryIdentity.romId) {
      return;
    }
    this.entryIdentity = { romId: entry.id };
    this.update({
      form: initialMetadata(entry),
      systemOverride: entry.metadata?.systemOverride ?? '',
      query: cleanTitle(entry),
      coverQuery: cleanTitle(entry),
      covers: [],
      results: [],
      error: '',
      notice: ''
    });
  }

  private formatCatalogueProgress(progress: CatalogueProgress): string {
    if (progress.phase === 'import') {
      const processed = progress.processed.toLocaleString();
      const total = progress.total === null ? '' : ` / ${progress.total.toLocaleString()}`;
      return `Importing ${processed}${total} games…`;
    }
    const phase = progress.phase === 'download' ? 'Downloading' : 'Extracting';
    const size = (progress.processed / 1048576).toFixed(1);
    const total = progress.total === null ? '' : ` / ${(progress.total / 1048576).toFixed(1)}`;
    return `${phase} ${size}${total} MiB`;
  }

  public connect(): () => void {
    return this.api.onMetadataCatalogueProgress(({ jobId, progress }) => {
      if (jobId === this.activeCatalogueJobId) {
        this.update({ catalogueProgress: this.formatCatalogueProgress(progress) });
      }
    });
  }

  public readonly set = (name: MetadataField, value: string): void => {
    this.edit({ form: { ...this.getSnapshot().form, [name]: value } });
  };
  public readonly setSystemOverride = (systemOverride: string): void => this.edit({ systemOverride });
  public readonly setQuery = (query: string): void => this.edit({ query });
  public readonly setCoverQuery = (coverQuery: string): void => this.edit({ coverQuery });
  public readonly toggleArtworkSearch = (): void =>
    this.update({ showArtworkSearch: !this.getSnapshot().showArtworkSearch });

  public readonly selectMetadataProvider = (metadataProviderId: string): void => {
    const state = this.getSnapshot();
    if (!state.busy && state.metadataProviderId !== metadataProviderId) {
      const catalogueAvailability =
        state.catalogueAvailability?.providerId === metadataProviderId ? state.catalogueAvailability : null;
      if (!catalogueAvailability) {
        this.catalogueStatusGeneration++;
      }
      this.update({
        metadataProviderId,
        results: [],
        notice: '',
        error: '',
        catalogueMessage: '',
        catalogueAvailability
      });
    }
  };

  public readonly selectArtworkProvider = (artworkProviderId: string): void => {
    if (!this.getSnapshot().busy) {
      this.update({ artworkProviderId, covers: [], notice: '', error: '' });
    }
  };

  public async loadCatalogueStatus(providerId: string, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      return;
    }
    const generation = ++this.catalogueStatusGeneration;
    const active = () => generation === this.catalogueStatusGeneration && !signal?.aborted;
    this.update({ catalogueAvailability: { providerId, status: null, error: '' } });
    try {
      const status = await this.api.getMetadataCatalogueStatus(providerId);
      if (active()) {
        this.update({ catalogueAvailability: { providerId, status, error: '' } });
      }
    } catch (reason) {
      if (active()) {
        this.update({ catalogueAvailability: { providerId, status: null, error: String(reason) } });
      }
    }
  }

  public search(entry: LibraryEntry, providerId = this.getSnapshot().metadataProviderId): Promise<void> {
    return this.executeForEntry(entry, async (isCurrent) => {
      const { query, systemOverride } = this.getSnapshot();
      this.update({ notice: '', results: [] });
      if (!providerId) {
        throw new Error('Choose a metadata provider.');
      }
      try {
        const results = await this.api.searchMetadata(
          providerId,
          query,
          systemOverride || entry.sourceSystemId
        );
        if (isCurrent()) {
          this.update({ results, notice: results.length ? '' : 'No metadata matched this title.' });
        }
      } catch (reason) {
        if (isCurrent() && this.getSnapshot().catalogueAvailability?.providerId === providerId) {
          await this.loadCatalogueStatus(providerId);
        }
        throw reason;
      }
    });
  }

  public apply(
    entry: LibraryEntry,
    id: string,
    onSaved: () => void,
    providerId = this.getSnapshot().metadataProviderId
  ): Promise<void> {
    return this.executeForEntry(entry, async (isCurrent) => {
      if (!providerId) {
        throw new Error('Choose a metadata provider.');
      }
      const metadata = await this.api.applyMetadataCandidate(providerId, { romId: entry.id }, id);
      if (isCurrent()) {
        this.update({
          form: metadata,
          results: [],
          notice: 'Metadata matched and saved.'
        });
      }
      // A completed write still requires a library refresh even if the editor changed games.
      onSaved();
    });
  }

  public refreshCatalogue(providerId = this.getSnapshot().metadataProviderId): Promise<void> {
    return this.execute(async () => {
      if (!providerId) {
        throw new Error('Choose a metadata provider.');
      }
      const jobId = `catalogue_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      this.activeCatalogueJobId = jobId;
      this.update({
        catalogueUpdating: true,
        catalogueMessage: '',
        catalogueProgress: '',
        results: [],
        notice: ''
      });
      try {
        const result = await this.api.refreshMetadataCatalogue(providerId, jobId);
        this.update({ catalogueMessage: `${result.count.toLocaleString()} games available.` });
      } finally {
        this.activeCatalogueJobId = null;
        this.update({ catalogueUpdating: false, catalogueProgress: '' });
        await this.loadCatalogueStatus(providerId);
      }
    });
  }

  public readonly cancelCatalogueUpdate = async (): Promise<void> => {
    const jobId = this.activeCatalogueJobId;
    if (!jobId) {
      return;
    }
    try {
      await this.api.cancelMetadataCatalogueUpdate(jobId);
    } catch (reason) {
      if (jobId === this.activeCatalogueJobId) {
        this.update({ error: String(reason) });
      }
    }
  };

  public artwork(entry: LibraryEntry, providerId = this.getSnapshot().artworkProviderId): Promise<void> {
    return this.executeForEntry(entry, async (isCurrent) => {
      const { systemOverride, coverQuery } = this.getSnapshot();
      this.update({ notice: '', covers: [] });
      if (!providerId) {
        throw new Error('Choose an artwork provider.');
      }
      const covers = await this.api.searchCovers(
        providerId,
        systemOverride || entry.sourceSystemId,
        coverQuery.trim(),
        detectRomRegion(entry.filename) ?? detectRomRegion(coverQuery)
      );
      if (isCurrent()) {
        this.update({
          covers,
          notice: covers.length ? '' : 'No downloadable box art matched this title. Try a shorter game title.'
        });
      }
    });
  }

  public readonly selectCover = (artworkId: string): void => {
    this.edit({
      form: { ...this.getSnapshot().form, artworkId },
      notice: 'Cover selected. Click Save manual metadata to keep it.'
    });
  };

  public save(entry: LibraryEntry, onSaved: () => void): Promise<void> {
    return this.executeForEntry(entry, async (isCurrent) => {
      const { form, systemOverride } = this.getSnapshot();
      const saved = await this.api.metadataSave({ romId: entry.id }, manualMetadata(form, systemOverride));
      if (isCurrent()) {
        this.update({ form: saved, notice: 'Manual metadata saved.' });
      }
      onSaved();
    });
  }

  private edit(patch: Partial<MetadataState>): void {
    if (!this.getSnapshot().busy) {
      this.update(patch);
    }
  }

  /** A game change replaces the identity object, including when switching away and back. */
  private executeForEntry(
    entry: LibraryEntry,
    operation: (isCurrent: () => boolean) => Promise<void>
  ): Promise<void> {
    const identity = this.entryIdentity;
    if (entry.id !== identity.romId) {
      return Promise.resolve();
    }
    const isCurrent = () => this.entryIdentity === identity;
    return this.execute(() => operation(isCurrent), isCurrent);
  }

  private async execute(operation: () => Promise<void>, isCurrent = () => true): Promise<void> {
    if (this.getSnapshot().busy) {
      return;
    }
    this.update({ busy: true, error: '' });
    try {
      await operation();
    } catch (reason) {
      if (isCurrent()) {
        this.update({ error: String(reason) });
      }
    } finally {
      this.update({ busy: false });
    }
  }
}
