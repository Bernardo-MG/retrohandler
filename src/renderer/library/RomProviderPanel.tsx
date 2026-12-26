import { ARTWORK_TYPES, METADATA_FIELDS } from '../../contracts/metadata/rom-metadata';
import type { RomProviderProps } from './RomProviderController';
import { useRomProvider } from './useRomProvider';

export function RomProviderPanel(props: RomProviderProps) {
  const { detail, systemId } = props;

  const {
    providers,
    artworkProviders,
    provider,
    artworkProvider,
    types,
    toggleType,
    fields,
    toggleField,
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
    busy,
    canApply,
    canEnrich
  } = useRomProvider(props);

  function confirmEnrichment() {
    if (window.confirm(`Enrich ${systemId ?? 'all systems'}?`)) {
      enrich();
    }
  }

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
                onChange={(e) => toggleField(field, e.target.checked)}
              />
              {field}
            </label>
          ))}
          <button disabled={!canApply} onClick={apply}>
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
            onChange={(e) => toggleType(type, e.target.checked)}
          />
          {type}
        </label>
      ))}
      <button disabled={!canEnrich} onClick={confirmEnrichment}>
        Enrich {systemId ?? 'all systems'}
      </button>
    </fieldset>
  );
}
