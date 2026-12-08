import type {
  RomSourceInfo,
  LibraryEntry,
  LibraryPage,
  LibraryPreferences,
  LibraryQuery,
  SystemCount
} from '../../../shared';
import type { DesktopApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';
import { systemPreferences, EMPTY_PAGE, libraryQuery, samePreferences } from './library-model';

type LibraryApi = Pick<
  DesktopApi,
  | 'listRomSources'
  | 'listSystems'
  | 'queryLibrary'
  | 'removeRomSource'
>;
type ReportError = (message: string) => void;
interface LibraryState {
  preferences: LibraryPreferences;
  romSources: RomSourceInfo[];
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
  private sourceRequest = 0;
  private systemRequest = 0;
  private pageRequest = 0;

  constructor(
    private readonly api: LibraryApi,
    initial: LibraryPreferences,
    private readonly reportError: ReportError
  ) {
    super({
      preferences: initial,
      romSources: [],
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

  public readonly reloadSources = async (): Promise<void> => {
    const request = ++this.sourceRequest;
    const romSources = await this.api.listRomSources();
    if (request === this.sourceRequest) {
      this.update({ romSources, revision: this.getSnapshot().revision + 1 });
    }
  };

  public async loadInitialSources(signal: AbortSignal): Promise<void> {
    const request = ++this.sourceRequest;
    const currentRequest = () => !signal.aborted && request === this.sourceRequest;
    try {
      const romSources = await this.api.listRomSources();
      if (!currentRequest()) {
        return;
      }
      this.update({ romSources });
    } catch (reason) {
      if (currentRequest()) {
        this.reportError(`Could not load ROM sources: ${String(reason)}`);
      }
    } finally {
      if (currentRequest()) {
        this.update({ ready: true, loading: false });
      }
    }
  }

  public async loadSystems(revision: number, signal: AbortSignal): Promise<void> {
    const request = ++this.systemRequest;
    const currentRequest = () => {
      const state = this.getSnapshot();
      return (
        !signal.aborted &&
        request === this.systemRequest &&
        revision === state.revision
      );
    };
    try {
      const systems = await this.api.listSystems();
      if (!currentRequest()) {
        return;
      }
      this.update({ systems });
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
        const lastOffset = Math.max(0, Math.floor((page.total - 1) / query.limit) * query.limit);
        if (offset > lastOffset) {
          this.update({ page, offset: lastOffset });
        } else {
          this.update({ page });
        }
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
      query.systemId === preferences.systemId &&
      query.sort === preferences.sort &&
      query.descending === preferences.descending &&
      query.identification === preferences.identification &&
      query.search === debouncedSearch &&
      query.offset === offset
    );
  }

  public readonly selectSystem = (systemId: string | null): void => {
    this.update({
      preferences: systemPreferences(this.getSnapshot().preferences, systemId),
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

  public readonly remove = async (source: string): Promise<void> => {
    try {
      await this.mutate(async () => {
        await this.api.removeRomSource(source);
        await this.reloadSources();
      });
    } catch (reason) {
      this.reportError(String(reason));
    }
  };

  private async mutate<T>(operation: () => Promise<T>): Promise<T> {
    if (this.getSnapshot().mutating) {
      throw new Error('A ROM source change is already running.');
    }
    this.update({ mutating: true });
    try {
      return await operation();
    } finally {
      this.update({ mutating: false });
    }
  }
}
