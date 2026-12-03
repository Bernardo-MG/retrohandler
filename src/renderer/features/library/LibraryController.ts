import type {
  CollectionInfo,
  LibraryEntry,
  LibraryPage,
  LibraryPreferences,
  LibraryQuery,
  SystemCount
} from '../../../shared';
import type { DesktopApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';
import {
  collectionPreferences,
  collectionSystemSelection,
  EMPTY_PAGE,
  libraryQuery,
  samePreferences,
  selectedCollection
} from './library-model';

type LibraryApi = Pick<
  DesktopApi,
  | 'listCollections'
  | 'listSystems'
  | 'queryLibrary'
  | 'bulkAssignSystem'
  | 'renameCollection'
  | 'removeCollection'
>;
type ReportError = (message: string) => void;
interface LibraryState {
  preferences: LibraryPreferences;
  collections: CollectionInfo[];
  ready: boolean;
  page: LibraryPage;
  systems: SystemCount[];
  offset: number;
  revision: number;
  loading: boolean;
  mutating: boolean;
  details: LibraryEntry | null;
  debouncedSearch: string;
}

export class LibraryController extends ControllerState<LibraryState> {
  private collectionRequest = 0;
  private systemRequest = 0;
  private pageRequest = 0;

  constructor(
    private readonly api: LibraryApi,
    initial: LibraryPreferences,
    private readonly reportError: ReportError
  ) {
    super({
      preferences: initial,
      collections: [],
      ready: false,
      page: EMPTY_PAGE,
      systems: [],
      offset: 0,
      revision: 0,
      loading: true,
      mutating: false,
      details: null,
      debouncedSearch: initial.search
    });
  }

  public readonly refresh = (): void => this.update({ revision: this.getSnapshot().revision + 1 });

  public readonly reloadCollections = async (): Promise<void> => {
    const request = ++this.collectionRequest;
    const collections = await this.api.listCollections();
    if (request === this.collectionRequest) {
      this.update({ collections, revision: this.getSnapshot().revision + 1 });
    }
  };

  public async loadInitialCollections(signal: AbortSignal): Promise<void> {
    const request = ++this.collectionRequest;
    const currentRequest = () => !signal.aborted && request === this.collectionRequest;
    try {
      const collections = await this.api.listCollections();
      if (!currentRequest()) {
        return;
      }
      const { preferences } = this.getSnapshot();
      this.update({ collections });
      if (preferences.selected && !selectedCollection(collections, preferences.selected)) {
        this.selectCollection(null);
      }
    } catch (reason) {
      if (currentRequest()) {
        this.reportError(`Could not load collections: ${String(reason)}`);
      }
    } finally {
      if (currentRequest()) {
        this.update({ ready: true, loading: false });
      }
    }
  }

  public async loadSystems(source: string | null, revision: number, signal: AbortSignal): Promise<void> {
    const request = ++this.systemRequest;
    const currentRequest = () => {
      const state = this.getSnapshot();
      return (
        !signal.aborted &&
        request === this.systemRequest &&
        source === state.preferences.selected &&
        revision === state.revision
      );
    };
    try {
      const systems = await this.api.listSystems(source);
      if (!currentRequest()) {
        return;
      }
      const { preferences } = this.getSnapshot();
      if (preferences.system && !systems.some((row) => row.system === preferences.system)) {
        // A background refresh must not close an open metadata editor.
        this.update({ systems, preferences: { ...preferences, system: null }, offset: 0 });
      } else {
        this.update({ systems });
      }
    } catch (reason) {
      if (currentRequest()) {
        this.reportError(String(reason));
      }
    }
  }

  public async loadPage(signal: AbortSignal): Promise<void> {
    const request = ++this.pageRequest;
    const { revision, preferences, debouncedSearch, offset } = this.getSnapshot();
    const query = libraryQuery(preferences, debouncedSearch, offset);
    const currentRequest = () => {
      const state = this.getSnapshot();
      return (
        !signal.aborted &&
        request === this.pageRequest &&
        revision === state.revision &&
        this.sameQuery(query)
      );
    };
    this.update({ loading: true });
    try {
      const page = await this.api.queryLibrary(query);
      if (currentRequest()) {
        this.update({ page });
      }
    } catch (reason) {
      if (currentRequest()) {
        this.reportError(String(reason));
      }
    } finally {
      if (currentRequest()) {
        this.update({ loading: false });
      }
    }
  }

  private sameQuery(query: LibraryQuery): boolean {
    const { preferences, debouncedSearch, offset } = this.getSnapshot();
    return (
      query.source === preferences.selected &&
      query.system === preferences.system &&
      query.sort === preferences.sort &&
      query.descending === preferences.descending &&
      query.identification === preferences.identification &&
      query.search === debouncedSearch &&
      query.offset === offset
    );
  }

  public readonly selectCollection = (source: string | null): void => {
    this.update({
      preferences: collectionPreferences(this.getSnapshot().preferences, source),
      debouncedSearch: '',
      offset: 0,
      details: null
    });
  };

  private updateFilter(patch: Partial<LibraryPreferences>, closeDetails = true): void {
    const { preferences, details, offset } = this.getSnapshot();
    this.update({
      preferences: { ...preferences, ...patch },
      offset: 0,
      details: closeDetails || offset !== 0 ? null : details
    });
  }

  public readonly filterSearch = (value: string): void =>
    this.updateFilter({ search: value.slice(0, 256) }, false);
  public readonly filterSystem = (system: string | null): void => this.updateFilter({ system });
  public readonly filterSort = (sort: LibraryPreferences['sort']): void => this.updateFilter({ sort });
  public readonly filterDescending = (descending: boolean): void => this.updateFilter({ descending });
  public readonly filterIdentification = (identification: LibraryPreferences['identification']): void =>
    this.updateFilter({ identification });
  public readonly setView = (view: LibraryPreferences['view']): void => {
    this.update({ preferences: { ...this.getSnapshot().preferences, view } });
  };
  public readonly applyPreferences = (preferences: LibraryPreferences): void => {
    if (!samePreferences(preferences, this.getSnapshot().preferences)) {
      this.update({ preferences, debouncedSearch: preferences.search, offset: 0, details: null });
    }
  };
  public readonly setOffset = (offset: number): void => {
    if (offset !== this.getSnapshot().offset) {
      this.update({ offset, details: null });
    }
  };
  public readonly setDetails = (details: LibraryEntry | null): void => this.update({ details });
  public readonly closeDetails = (): void => this.setDetails(null);

  public setDebouncedSearch(debouncedSearch: string): void {
    if (
      debouncedSearch === this.getSnapshot().preferences.search &&
      debouncedSearch !== this.getSnapshot().debouncedSearch
    ) {
      this.update({ debouncedSearch });
    }
  }

  public readonly assignCollectionSystem = (source: string, systemOverride: string | null): Promise<number> =>
    this.mutate(async () => {
      const updated = await this.api.bulkAssignSystem(collectionSystemSelection(source), systemOverride);
      await this.reloadCollections();
      return updated;
    });
  public readonly rename = async (source: string, label: string): Promise<void> => {
    try {
      await this.mutate(async () => {
        await this.api.renameCollection(source, label);
        await this.reloadCollections();
      });
    } catch (reason) {
      this.reportError(String(reason));
    }
  };
  public readonly remove = async (source: string): Promise<void> => {
    try {
      await this.mutate(async () => {
        await this.api.removeCollection(source);
        if (this.getSnapshot().preferences.selected === source) {
          this.selectCollection(null);
        }
        await this.reloadCollections();
      });
    } catch (reason) {
      this.reportError(String(reason));
    }
  };

  private async mutate<T>(operation: () => Promise<T>): Promise<T> {
    if (this.getSnapshot().mutating) {
      throw new Error('A collection change is already running.');
    }
    this.update({ mutating: true });
    try {
      return await operation();
    } finally {
      this.update({ mutating: false });
    }
  }
}
