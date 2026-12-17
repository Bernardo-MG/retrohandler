import { useEffect, useState } from 'react';
import { collectionApi } from '../api/desktop-api';
import { ARTWORK_TYPES, METADATA_FIELDS } from '../../contracts/collection-metadata';
import type { ArtworkType, CollectionMetadata, MetadataField } from '../../contracts/collection-metadata';
import type { CollectionArtworkProvider, CollectionEnrichmentRequest } from '../../contracts/collection-api';
import type { MetadataCandidate } from '../../contracts/plugins/metadata';
import type { RegistryIdentity } from '../../contracts/registry-identity';

interface Props {
  detail: CollectionMetadata | null;
  systemId: string | null;
  busy: boolean;
  onApply: (provider: string, candidate: string, fields: readonly MetadataField[]) => void;
  onEnrich: (request: CollectionEnrichmentRequest) => void;
}

export function CollectionProviderPanel({ detail, systemId, busy, onApply, onEnrich }: Props) {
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
  return (
    <fieldset disabled={busy || searching}>
      <legend>Provider metadata and enrichment</legend>
      {error && <p role="alert">{error}</p>}
      <label>
        Metadata provider{' '}
        <select
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value);
            setResults([]);
            setCandidate('');
          }}
        >
          <option value="">None</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {detail && (
        <div>
          <label>
            Search title{' '}
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setResults([]);
                setCandidate('');
              }}
            />
          </label>
          <button disabled={!provider || !query.trim()} onClick={() => void search()}>
            Search metadata
          </button>
          {searching && <p role="status">Searching metadata…</p>}
          <label>
            Candidate{' '}
            <select value={candidate} onChange={(e) => setCandidate(e.target.value)}>
              <option value="">Choose a result</option>
              {results.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} — {r.released} {r.platform}
                </option>
              ))}
            </select>
          </label>
          {METADATA_FIELDS.map((field) => (
            <label key={field}>
              <input
                type="checkbox"
                checked={fields.includes(field)}
                onChange={(e) =>
                  setFields((old) => (e.target.checked ? [...old, field] : old.filter((f) => f !== field)))
                }
              />
              {field}
            </label>
          ))}
          <button
            disabled={!candidate || !fields.length}
            onClick={() => onApply(provider, candidate, fields)}
          >
            Apply selected fields
          </button>
        </div>
      )}
      <label>
        Artwork provider{' '}
        <select
          value={artworkProvider}
          onChange={(e) => {
            setArtworkProvider(e.target.value);
            setTypes([]);
          }}
        >
          <option value="">None</option>
          {artworkProviders.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {ARTWORK_TYPES.filter((type) => supported.includes(type)).map((type) => (
        <label key={type}>
          <input
            type="checkbox"
            checked={types.includes(type)}
            onChange={(e) =>
              setTypes((old) => (e.target.checked ? [...old, type] : old.filter((t) => t !== type)))
            }
          />
          {type}
        </label>
      ))}
      <button
        disabled={(!provider && !types.length) || (!!artworkProvider && !types.length)}
        onClick={() => {
          if (window.confirm(`Enrich ${systemId ?? 'all systems'}?`)) {
            onEnrich({
              systemId,
              ...(provider ? { metadataProviderId: provider } : {}),
              ...(artworkProvider && types.length
                ? { artworkProviderId: artworkProvider, artworkTypes: types }
                : {})
            });
          }
        }}
      >
        Enrich {systemId ?? 'all systems'}
      </button>
    </fieldset>
  );
}
