import { useEffect, useState } from 'react';
import { collectionApi } from '../api/desktop-api';
import type { ArtworkType, CollectionMetadata, MetadataField } from '../../contracts/collection-metadata';
import type { CollectionArtworkProvider, CollectionEnrichmentRequest } from '../../contracts/collection-api';
import type { MetadataCandidate } from '../../contracts/plugins/metadata';
import type { RegistryIdentity } from '../../contracts/registry-identity';

export interface CollectionProviderProps {
  detail: CollectionMetadata | null;
  systemId: string | null;
  busy: boolean;
  onApply: (provider: string, candidate: string, fields: readonly MetadataField[]) => void;
  onEnrich: (request: CollectionEnrichmentRequest) => void;
}

export function useCollectionProvider({
  detail,
  systemId,
  busy,
  onApply,
  onEnrich
}: CollectionProviderProps) {
  const api = collectionApi();
  const [providers, setProviders] = useState<RegistryIdentity[]>([]);
  const [artworkProviders, setArtworkProviders] = useState<CollectionArtworkProvider[]>([]);
  const [provider, setProvider] = useState('');
  const [artworkProvider, setArtworkProvider] = useState('');
  const [types, setTypes] = useState<ArtworkType[]>([]);
  const [fields, setFields] = useState<MetadataField[]>([]);
  const [query, setQuery] = useState(detail?.title ?? '');
  const [results, setResults] = useState<MetadataCandidate[]>([]);
  const [candidate, setCandidate] = useState('');
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    let mounted = true;
    void Promise.all([api.listMetadataProviders(), api.listCollectionArtworkProviders()])
      .then(([metadata, artwork]) => {
        if (mounted) {
          setProviders(metadata);
          setArtworkProviders(artwork);
        }
      })
      .catch((reason) => {
        if (mounted) {
          setError(String(reason));
        }
      });
    return () => {
      mounted = false;
    };
  }, [api]);
  const supported = artworkProviders.find((p) => p.id === artworkProvider)?.artworkTypes ?? [];
  async function search() {
    if (!detail || !provider || !query.trim()) {
      return;
    }
    setSearching(true);
    setError('');
    setResults([]);
    setCandidate('');
    try {
      setResults(await api.searchMetadata(provider, query.trim(), detail.systemId));
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSearching(false);
    }
  }
  function changeProvider(value: string) {
    setProvider(value);
    setResults([]);
    setCandidate('');
  }
  function changeQuery(value: string) {
    setQuery(value);
    setResults([]);
    setCandidate('');
  }
  function changeArtworkProvider(value: string) {
    setArtworkProvider(value);
    setTypes([]);
  }
  function enrich() {
    if (window.confirm(`Enrich ${systemId ?? 'all systems'}?`)) {
      onEnrich({
        systemId,
        ...(provider ? { metadataProviderId: provider } : {}),
        ...(artworkProvider && types.length
          ? { artworkProviderId: artworkProvider, artworkTypes: types }
          : {})
      });
    }
  }
  return {
    providers,
    artworkProviders,
    provider,
    artworkProvider,
    types,
    setTypes,
    fields,
    setFields,
    query,
    results,
    candidate,
    setCandidate,
    error,
    searching,
    supported,
    search,
    changeProvider,
    changeQuery,
    changeArtworkProvider,
    enrich,
    apply: () => onApply(provider, candidate, fields),
    busy
  };
}
