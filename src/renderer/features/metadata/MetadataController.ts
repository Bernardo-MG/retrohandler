import type {
  DesktopApi,
  GameMetadataInput,
  LaunchBoxDownloadProgress,
  LibraryEntry,
  MetadataCandidate,
  CoverChoice,
  MetadataPreferences
} from '../../../shared';
import { ControllerState } from '../../controllers/controller-state';
import { cleanTitle, initialMetadata, manualMetadata, type MetadataField } from './metadata-model';

type MetadataApi = Pick<
  DesktopApi,
  | 'searchMetadata'
  | 'applyMetadataCandidate'
  | 'downloadLaunchBox'
  | 'cancelLaunchBoxDownload'
  | 'importLaunchBox'
  | 'searchCovers'
  | 'metadataSave'
  | 'onLaunchBoxProgress'
>;
interface MetadataState {
  metadataProviderId: string;
  artworkProviderId: string;
  showArtworkSearch: boolean;
  form: GameMetadataInput;
  systemOverride: string;
  query: string;
  results: MetadataCandidate[];
  imported: string;
  coverQuery: string;
  covers: CoverChoice[];
  updating: boolean;
  updateProgress: LaunchBoxDownloadProgress | null;
  busy: boolean;
  error: string;
  notice: string;
}

export class MetadataController extends ControllerState<MetadataState> {
  private entryIdentity: Pick<LibraryEntry, 'source' | 'relativePath'>;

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
      imported: '',
      coverQuery: cleanTitle(entry),
      covers: [],
      updating: false,
      updateProgress: null,
      busy: false,
      error: '',
      notice: ''
    });
    this.entryIdentity = this.target(entry);
  }

  public resetForNewGame(entry: LibraryEntry): void {
    const { source, relativePath } = this.entryIdentity;
    if (entry.source === source && entry.relativePath === relativePath) {
      return;
    }
    this.entryIdentity = this.target(entry);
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

  public connect(): () => void {
    return this.api.onLaunchBoxProgress((updateProgress) => this.update({ updateProgress }));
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
    if (!this.getSnapshot().busy) {
      this.update({ metadataProviderId, results: [], notice: '', error: '' });
    }
  };

  public readonly selectArtworkProvider = (artworkProviderId: string): void => {
    if (!this.getSnapshot().busy) {
      this.update({ artworkProviderId, covers: [], notice: '', error: '' });
    }
  };

  public search(entry: LibraryEntry, providerId = this.getSnapshot().metadataProviderId): Promise<void> {
    return this.executeForEntry(entry, async (isCurrent) => {
      const { query, systemOverride } = this.getSnapshot();
      this.update({ notice: '', results: [] });
      if (!providerId) {
        throw new Error('Choose a metadata provider.');
      }
      const results = await this.api.searchMetadata(providerId, query, systemOverride || entry.system);
      if (isCurrent()) {
        this.update({ results });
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
      const metadata = await this.api.applyMetadataCandidate(providerId, this.target(entry), id);
      if (isCurrent()) {
        this.update({
          form: metadata,
          systemOverride: metadata.systemOverride ?? this.getSnapshot().systemOverride,
          results: [],
          notice: 'Metadata matched and saved.'
        });
      }
      // A completed write still requires a library refresh even if the editor changed games.
      onSaved();
    });
  }

  public readonly updateLaunchBox = (): Promise<void> =>
    this.execute(async () => {
      this.update({ updating: true, imported: '', updateProgress: null });
      try {
        const result = await this.api.downloadLaunchBox();
        this.update({
          imported: `${result.count.toLocaleString()} LaunchBox games downloaded and imported.`
        });
      } finally {
        this.update({ updating: false });
      }
    });

  public readonly cancelLaunchBox = async (): Promise<void> => {
    try {
      await this.api.cancelLaunchBoxDownload();
    } catch (reason) {
      this.update({ error: String(reason) });
    }
  };

  public readonly importLaunchBox = (): Promise<void> =>
    this.execute(async () => {
      this.update({ imported: '' });
      const result = await this.api.importLaunchBox();
      if (result) {
        this.update({ imported: `${result.count.toLocaleString()} LaunchBox games imported.` });
      }
    });

  public artwork(
    entry: LibraryEntry,
    refresh = false,
    providerId = this.getSnapshot().artworkProviderId
  ): Promise<void> {
    return this.executeForEntry(entry, async (isCurrent) => {
      const { systemOverride, coverQuery } = this.getSnapshot();
      this.update({ notice: '', covers: [] });
      if (!providerId) {
        throw new Error('Choose an artwork provider.');
      }
      const covers = await this.api.searchCovers(
        providerId,
        systemOverride.trim() || entry.system,
        coverQuery.trim(),
        entry.relativePath,
        refresh
      );
      if (isCurrent()) {
        this.update({
          covers,
          notice: covers.length
            ? ''
            : 'No downloadable box art matched this title. Try a shorter game title or refresh the catalogue.'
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
      const saved = await this.api.metadataSave(this.target(entry), manualMetadata(form, systemOverride));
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
    if (entry.source !== identity.source || entry.relativePath !== identity.relativePath) {
      return Promise.resolve();
    }
    const isCurrent = () => this.entryIdentity === identity;
    return this.execute(() => operation(isCurrent), isCurrent);
  }

  private target(entry: LibraryEntry) {
    return { source: entry.source, relativePath: entry.relativePath };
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
