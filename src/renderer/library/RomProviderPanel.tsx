import { ARTWORK_TYPES, METADATA_FIELDS } from '../../contracts/metadata/rom-metadata';
import type { RomProviderProps } from './RomProviderController';
import { useRomProvider } from './useRomProvider';

export function RomProviderPanel(props: RomProviderProps & { searchOnly?: boolean }) {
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
    <fieldset className="release-panel" disabled={busy || searching}>
      {!props.searchOnly && <legend>Provider metadata and enrichment</legend>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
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
        <div className="provider-search">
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
          <div className="provider-options">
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
          </div>
          <button className="primary" disabled={!canApply} onClick={apply}>
            Apply selected fields
          </button>
        </div>
      )}
      {!props.searchOnly && (
        <>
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
          <div className="provider-options">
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
          </div>
          <button className="primary" disabled={!canEnrich} onClick={confirmEnrichment}>
            Enrich {systemId ?? 'all systems'}
          </button>
        </>
      )}
    </fieldset>
  );
}
