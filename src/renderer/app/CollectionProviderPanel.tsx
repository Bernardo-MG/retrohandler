import { ARTWORK_TYPES, METADATA_FIELDS } from '../../contracts/collection-metadata';
import { useCollectionProvider, type CollectionProviderProps } from './useCollectionProvider';

export function CollectionProviderPanel(props: CollectionProviderProps) {
  const { detail, systemId } = props;
  const {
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
    apply,
    busy
  } = useCollectionProvider(props);
  return (
    <fieldset disabled={busy || searching}>
      <legend>Provider metadata and enrichment</legend>
      {error && <p role="alert">{error}</p>}
      <label>
        Metadata provider{' '}
        <select value={provider} onChange={(e) => changeProvider(e.target.value)}>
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
            Search title <input value={query} onChange={(e) => changeQuery(e.target.value)} />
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
          <button disabled={!candidate || !fields.length} onClick={apply}>
            Apply selected fields
          </button>
        </div>
      )}
      <label>
        Artwork provider{' '}
        <select value={artworkProvider} onChange={(e) => changeArtworkProvider(e.target.value)}>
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
        onClick={enrich}
      >
        Enrich {systemId ?? 'all systems'}
      </button>
    </fieldset>
  );
}
