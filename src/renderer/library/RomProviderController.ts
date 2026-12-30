import type { MetadataPreferences } from '../../contracts/settings/settings';
import type { DesktopApi } from '../../contracts/desktop-api';
import { ControllerState } from '../controllers/controller-state';
import type { ArtworkType, RomMetadataDetails, MetadataField } from '../../contracts/metadata/rom-metadata';
import type { RomArtworkProvider, RomEnrichmentRequest } from '../../contracts/library/library-api';
import type { MetadataCandidate, MetadataSearchProgress } from '../../contracts/plugins/metadata';
import { ProviderSearch } from './provider-search';
import type { RegistryIdentity } from '../../contracts/registry-identity';

export interface RomProviderProps {
  readonly preferences: MetadataPreferences;
  readonly detail: RomMetadataDetails | null;
  readonly systemId: string | null;
  readonly busy: boolean;
  readonly references?: import('../../contracts/metadata/rom-metadata').ReferenceCatalogues | null;
  readonly onApply: (
    provider: string,
    candidate: string,
    fields: readonly MetadataField[]
  ) => Promise<boolean | undefined>;
  readonly onEnrich: (request: RomEnrichmentRequest) => void;
}

interface ProviderState {
  providers: RegistryIdentity[];
  artworkProviders: RomArtworkProvider[];
  provider: string;
  artworkProvider: string;
  types: ArtworkType[];
  fields: MetadataField[];
  query: string;
  results: MetadataCandidate[];
  candidate: string;
  error: string;
  searching: boolean;
  searched: boolean;
  progress: MetadataSearchProgress | null;
}

export class RomProviderController extends ControllerState<ProviderState> {

  private readonly lifecycle = new ProviderSearch();
  private discovery = 0;
  private jobId: string | null = null;

  constructor(
    private readonly api: Pick<
      DesktopApi,
      'listArtworkProviders' | 'listMetadataProviders' | 'searchMetadata'
    > &
      Partial<Pick<DesktopApi, 'onMetadataSearchProgress' | 'cancelMetadataSearch'>>,
    title: string,
    private readonly preferences?: MetadataPreferences
  ) {
    super({
      providers: [],
      artworkProviders: [],
      provider: '',
      artworkProvider: '',
      types: [],
      fields: [],
      query: title,
      results: [],
      candidate: '',
      error: '',
      searching: false,
      searched: false,
      progress: null
    });
  }

  // Lifecycle hooks

  public dispose() {
    this.discovery++;
    this.cancelSearch();
  }

  // Event handlers

  public readonly changeArtworkProvider = (artworkProvider: string) =>
    this.update({ artworkProvider, types: [] });

  public readonly changeProvider = (provider: string) => this.resetSearch({ provider });

  public readonly changeQuery = (query: string) => this.resetSearch({ query });

  public readonly setCandidate = (candidate: string) => this.update({ candidate, fields: [] });

  public readonly toggleField = (field: MetadataField, checked: boolean) => {
    const fields = this.getSnapshot().fields.filter((value) => value !== field);
    this.update({ fields: checked ? [...fields, field] : fields });
  };

  public readonly toggleType = (type: ArtworkType, checked: boolean) => {
    const types = this.getSnapshot().types.filter((value) => value !== type);
    this.update({ types: checked ? [...types, type] : types });
  };

  // Data loading

  public async load() {
    const revision = ++this.discovery;
    try {
      const [providers, artworkProviders] = await Promise.all([
        this.api.listMetadataProviders(),
        this.api.listArtworkProviders()
      ]);
      if (revision === this.discovery) {
        const provider = providers.some((item) => item.id === this.preferences?.startWith)
          ? (this.preferences?.startWith ?? '')
          : '';
        const artworkProvider = artworkProviders.some((item) => item.id === this.preferences?.artwork)
          ? (this.preferences?.artwork ?? '')
          : '';
        this.update({ providers, artworkProviders, provider, artworkProvider });
      }
    } catch (reason) {
      if (revision === this.discovery) {
        this.update({ error: String(reason) });
      }
    }
  }

  // Public methods

  public actions(props: RomProviderProps) {
    const { detail, systemId, busy, onApply, onEnrich } = props;
    const { provider, artworkProvider, artworkProviders, types, fields, candidate, results, searching } =
      this.getSnapshot();
    const supported = artworkProviders.find((p) => p.id === artworkProvider)?.artworkTypes ?? [];
    const canApply =
      !!detail &&
      !!provider &&
      !busy &&
      !searching &&
      fields.length > 0 &&
      results.some((result) => result.id === candidate);
    const canEnrich =
      !busy && !searching && (!!provider || types.length > 0) && (!artworkProvider || types.length > 0);
    return {
      supported,
      canApply,
      canEnrich,
      busy,
      changeProvider: this.changeProvider,
      changeQuery: this.changeQuery,
      changeArtworkProvider: this.changeArtworkProvider,
      setCandidate: this.setCandidate,
      toggleField: this.toggleField,
      toggleType: this.toggleType,
      search: () => this.search(detail),
      cancelSearch: this.cancelSearch,
      apply: () => {
        if (canApply) {
          onApply(provider, candidate, fields);
        }
      },
      enrich: () => {
        if (canEnrich) {
          onEnrich({
            systemId,
            ...(provider ? { metadataProviderId: provider } : {}),
            ...(artworkProvider && types.length
              ? { artworkProviderId: artworkProvider, artworkTypes: types }
              : {})
          });
        }
      }
    };
  }

  public async search(detail: RomMetadataDetails | null) {
    const { provider, query } = this.getSnapshot();
    if (this.jobId || this.getSnapshot().searching || !detail || !provider || !query.trim()) {
      return;
    }
    const revision = this.lifecycle.begin();
    const jobId = crypto.randomUUID();
    this.jobId = jobId;
    this.update({
      searching: true,
      searched: false,
      progress: null,
      error: '',
      results: [],
      candidate: '',
      fields: []
    });
    const unsubscribe = this.api.onMetadataSearchProgress?.((update) => {
      if (update.jobId === jobId && this.lifecycle.matches(revision)) {
        this.update({ progress: update.progress });
      }
    });
    try {
      const results = await this.api.searchMetadata(provider, query.trim(), detail.systemId, jobId);
      if (this.lifecycle.matches(revision)) {
        this.update({ results, searched: true });
      }
    } catch (reason) {
      if (this.lifecycle.matches(revision)) {
        this.update({ error: String(reason) });
      }
    } finally {
      unsubscribe?.();
      if (this.jobId === jobId) {
        this.jobId = null;
        this.update({ searching: false, progress: null });
      }
    }
  }

  public readonly cancelSearch = () => {
    const jobId = this.jobId;
    this.lifecycle.invalidate();
    if (jobId) {
      void this.api.cancelMetadataSearch?.(jobId).catch(() => undefined);
    }
    this.update({
      searching: !!jobId,
      searched: false,
      progress: jobId ? { message: 'Cancelling search…', processed: 0, total: null } : null
    });
  };

  // Private methods

  private resetSearch(patch: Partial<ProviderState>) {
    this.cancelSearch();
    this.update({
      ...patch,
      searching: false,
      searched: false,
      progress: null,
      results: [],
      candidate: '',
      fields: [],
      error: ''
    });
  }

}
