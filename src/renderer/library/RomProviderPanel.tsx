import { ARTWORK_TYPES, METADATA_FIELDS } from '../../contracts/metadata/rom-metadata';
import type { MetadataField } from '../../contracts/metadata/rom-metadata';
import { InspectorIcon } from './InspectorIcon';
import type { RomProviderProps } from './RomProviderController';
import { useRomProvider } from './useRomProvider';

const fieldLabels: Record<MetadataField, string> = {
  description: 'Description',
  developers: 'Developers',
  genres: 'Genres',
  languages: 'Languages',
  maxPlayers: 'Players',
  publishers: 'Publishers',
  regions: 'Regions',
  releaseDate: 'Release date',
  title: 'Title',
  version: 'Version'
};
const sortedFields = [...METADATA_FIELDS].sort((a, b) => fieldLabels[a].localeCompare(fieldLabels[b]));

export function RomProviderPanel(props: RomProviderProps & { searchOnly?: boolean; onClose?: () => void }) {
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

  function selectAllFields() {
    sortedFields.forEach((field) => toggleField(field, true));
  }

  function clearFields() {
    sortedFields.forEach((field) => toggleField(field, false));
  }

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
          {error.includes('LaunchBox catalogue is missing')
            ? 'The LaunchBox catalogue has not been downloaded. Refresh it in Configuration before searching.'
            : error.replace(/^Error: Error invoking remote method '[^']+': (?:Error: )?/, '')}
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
          <div className="metadata-query-row">
            <label>
              Search title <input value={query} onChange={(e) => changeQuery(e.target.value)} />
            </label>
            <button className="primary" disabled={!provider || !query.trim()} onClick={search}>
              <InspectorIcon name="search" /> Search
            </button>
          </div>
          <h3>Search results</h3>
          {searching ? (
            <p role="status">Searching metadata…</p>
          ) : results.length === 0 ? (
            <p className="metadata-search-empty">{error ? 'Search failed. Resolve the error and try again.' : provider ? 'Search for matching releases.' : 'Select a metadata provider to begin.'}</p>
          ) : (
            <div className="metadata-result-list" role="group" aria-label="Search results">
              {results.map((result) => (
                <label key={result.id} className="metadata-result">
                  <input type="radio" name="metadata-result" checked={candidate === result.id} onChange={() => setCandidate(result.id)} />
                  <span><strong>{result.title}</strong><small>{[result.released, result.platform].filter(Boolean).join(' · ')}</small></span>
                </label>
              ))}
            </div>
          )}
          <div className="metadata-field-heading">
            <h3>Fields to update</h3>
            <button type="button" onClick={selectAllFields}>Select all</button>
            <button type="button" onClick={clearFields}>Clear</button>
          </div>
          <div className="provider-options metadata-field-grid">
            {sortedFields.map((field) => (
              <label key={field}>
                <input type="checkbox" checked={fields.includes(field)} onChange={(e) => toggleField(field, e.target.checked)} />
                {fieldLabels[field]}
              </label>
            ))}
          </div>
          <div className="metadata-search-footer">
            {props.onClose && <button type="button" onClick={props.onClose}>Cancel</button>}
            <button className="primary" disabled={!canApply} onClick={apply}>Apply metadata</button>
          </div>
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
