import { useEffect, useState } from 'react';
import { desktopApi } from '../api/desktop-api';
import type { MetadataPatch } from '../../contracts/metadata/rom-metadata';
import { MetadataSearchProgressView } from './MetadataSearchProgressView';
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
    searched,
    progress,
    cancelSearch,
    supported,
    search,
    changeProvider,
    changeQuery,
    changeArtworkProvider,
    enrich,
    busy,
    canApply,
    canEnrich
  } = useRomProvider(props);

  const romId = detail?.romId;
  const previewKey = JSON.stringify([romId, provider, candidate]);
  const [preview, setPreview] = useState<{ key: string; patch?: MetadataPatch; error?: string } | null>(null);
  useEffect(() => {
    setPreview(null);
    if (!romId || !provider || !candidate) {
      return;
    }
    let active = true;
    void desktopApi()
      .previewRomMetadata(provider, romId, candidate)
      .then(
        (patch) => {
          if (active) {
            setPreview({ key: previewKey, patch });
          }
        },
        (reason: unknown) => {
          if (active) {
            setPreview({ key: previewKey, error: String(reason) });
          }
        }
      );
    return () => {
      active = false;
    };
  }, [romId, provider, candidate, previewKey]);
  const noMatches = searched && !searching && !error && results.length === 0;
  const currentPreview = candidate && !searching && preview?.key === previewKey ? preview : null;
  const patch = currentPreview?.patch;
  const available = sortedFields.filter((field) => patch?.[field] !== undefined);
  const selected = fields.filter((field) => available.includes(field));

  function selectAllFields() {
    sortedFields.forEach((field) => toggleField(field, available.includes(field)));
  }

  function display(field: MetadataField, value: MetadataPatch[MetadataField]) {
    if (Array.isArray(value)) {
      const refs =
        field === 'genres' || field === 'regions' || field === 'languages'
          ? props.references?.[field]
          : undefined;
      return (
        value.map((code) => refs?.find((ref) => ref.code === code)?.name ?? code).join(', ') || 'Unknown'
      );
    }
    return value == null || value === '' ? 'Unknown' : String(value);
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
    <fieldset className="release-panel" disabled={busy}>
      {!props.searchOnly && <legend>Provider metadata and enrichment</legend>}
      {error && (
        <p className="error" role="alert">
          {error.replace(/^Error: Error invoking remote method '[^']+': (?:Error: )?/, '')}
        </p>
      )}
      <label>
        Metadata provider{' '}
        <select disabled={searching} value={provider} onChange={(e) => changeProvider(e.target.value)}>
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
              Search title{' '}
              <input disabled={searching} value={query} onChange={(e) => changeQuery(e.target.value)} />
            </label>
            <button className="primary" disabled={searching || !provider || !query.trim()} onClick={search}>
              <InspectorIcon name="search" /> Search
            </button>
          </div>
          <div className="metadata-comparison-layout">
            <section className="metadata-results-column">
              <h3>Search results</h3>
              {searching ? (
                <MetadataSearchProgressView progress={progress} onCancel={cancelSearch} />
              ) : results.length === 0 ? (
                <p className="metadata-search-empty" role="status">
                  {error
                    ? 'Search failed. Resolve the error and try again.'
                    : searched
                      ? 'No matching releases found for this system. Try a different search title.'
                      : provider
                        ? 'Search for matching releases.'
                        : 'Select a metadata provider to begin.'}
                </p>
              ) : (
                <div className="metadata-result-list" role="group" aria-label="Search results">
                  {results.map((result) => (
                    <label key={result.id} className="metadata-result">
                      <input
                        type="radio"
                        name="metadata-result"
                        checked={candidate === result.id}
                        onChange={() => setCandidate(result.id)}
                      />
                      <span>
                        <strong>{result.title}</strong>
                        <small>{[result.released, result.platform].filter(Boolean).join(' · ')}</small>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </section>
            <section className="metadata-preview-column">
              <div className="metadata-field-heading">
                <h3>Metadata preview</h3>
                <button type="button" disabled={!available.length} onClick={selectAllFields}>
                  Select all
                </button>
                <button type="button" disabled={!selected.length} onClick={clearFields}>
                  Clear
                </button>
              </div>
              {noMatches ? (
                <p className="metadata-search-empty" role="status">
                  No metadata to preview.
                </p>
              ) : searching ? (
                <p className="metadata-search-empty">Waiting for search results…</p>
              ) : error ? (
                <p className="metadata-search-empty">Metadata preview unavailable.</p>
              ) : !candidate ? (
                <p className="metadata-search-empty">Select a result to preview metadata.</p>
              ) : currentPreview?.error ? (
                <p className="error" role="alert">
                  {currentPreview.error}
                </p>
              ) : !patch ? (
                <p role="status">Loading metadata preview…</p>
              ) : !available.length ? (
                <p className="metadata-search-empty" role="status">
                  No metadata available for this release.
                </p>
              ) : (
                <table className="metadata-comparison-table">
                  <thead>
                    <tr>
                      <th>Field</th>
                      <th>Current value</th>
                      <th>Provider value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedFields.map((field) => {
                      const value = patch[field];
                      const enabled = available.includes(field);
                      const changed = enabled && JSON.stringify(detail[field]) !== JSON.stringify(value);
                      return (
                        <tr key={field}>
                          <th scope="row">
                            <label>
                              <input
                                type="checkbox"
                                disabled={!enabled}
                                checked={selected.includes(field)}
                                onChange={(e) => toggleField(field, e.target.checked)}
                              />
                              {fieldLabels[field]}
                            </label>
                          </th>
                          <td>{display(field, detail[field])}</td>
                          <td className={changed ? 'metadata-value-changed' : undefined}>
                            {!enabled ? (
                              'Not available'
                            ) : field === 'description' && typeof value === 'string' && value.length > 120 ? (
                              <details>
                                <summary>{value.slice(0, 120)}…</summary>
                                {value}
                              </details>
                            ) : (
                              display(field, value)
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          </div>
          <div className="metadata-search-footer">
            <span className="metadata-selected-count">{selected.length} fields selected</span>
            {props.onClose && (
              <button type="button" onClick={props.onClose}>
                Cancel
              </button>
            )}
            <button
              className="primary"
              disabled={!canApply || !selected.length}
              onClick={() => void props.onApply(provider, candidate, selected)}
            >
              Apply metadata ({selected.length})
            </button>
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
