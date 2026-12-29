import type { MetadataPreferences } from '../../contracts/settings/settings';
import type { DesktopApi } from '../../contracts/desktop-api';
import { ControllerState } from '../controllers/controller-state';
import type { ArtworkType, RomMetadataDetails, MetadataField } from '../../contracts/metadata/rom-metadata';
import type { RomArtworkProvider, RomEnrichmentRequest } from '../../contracts/library/library-api';
import type { MetadataCandidate } from '../../contracts/plugins/metadata';
import { ProviderSearch } from './provider-search';
import type { RegistryIdentity } from '../../contracts/registry-identity';

export interface RomProviderProps {
  readonly preferences: MetadataPreferences;
  readonly detail: RomMetadataDetails | null;
  readonly systemId: string | null;
  readonly busy: boolean;
  readonly onApply: (provider: string, candidate: string, fields: readonly MetadataField[]) => void;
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
}

export class RomProviderController extends ControllerState<ProviderState> {

  private readonly lifecycle = new ProviderSearch();
  private discovery = 0;

  constructor(
    private readonly api: Pick<
      DesktopApi,
      'listArtworkProviders' | 'listMetadataProviders' | 'searchMetadata'
    >,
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
      searching: false
    });
  }

  // Lifecycle hooks

  public dispose() {
    this.discovery++;
    this.lifecycle.invalidate();
  }

  // Event handlers

  public readonly changeArtworkProvider = (artworkProvider: string) =>
    this.update({ artworkProvider, types: [] });

  public readonly changeProvider = (provider: string) => this.resetSearch({ provider });

  public readonly changeQuery = (query: string) => this.resetSearch({ query });

  public readonly setCandidate = (candidate: string) => this.update({ candidate });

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
    if (!detail || !provider || !query.trim()) {
      return;
    }
    const revision = this.lifecycle.begin();
    this.update({ searching: true, error: '', results: [], candidate: '' });
    try {
      const results = await this.api.searchMetadata(provider, query.trim(), detail.systemId);
      if (this.lifecycle.matches(revision)) {
        this.update({ results });
      }
    } catch (reason) {
      if (this.lifecycle.matches(revision)) {
        this.update({ error: String(reason) });
      }
    } finally {
      if (this.lifecycle.matches(revision)) {
        this.update({ searching: false });
      }
    }
  }

  // Private methods

  private resetSearch(patch: Partial<ProviderState>) {
    this.lifecycle.invalidate();
    this.update({ ...patch, searching: false, results: [], candidate: '', error: '' });
  }

}
