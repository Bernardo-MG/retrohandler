import { createPortal } from 'react-dom';
import type { MetadataCatalogueStatus } from '../../../contracts/plugins/metadata-catalogue';
import type { SystemDefinition } from '../../../shared';
import { systemName } from '../../utils/system-name';
import { useMetadata, type MetadataViewModel, type MetadataPanelProps } from './useMetadata';

const catalogueStatusMessages: Record<MetadataCatalogueStatus, string> = {
  available: 'Catalogue available. Ready to search.',
  missing: 'Catalogue is missing. Refresh it before searching.',
  incompatible: 'Catalogue format is incompatible. Refresh it before searching.',
  invalid: 'Catalogue cannot be read safely. Close other applications using it and try refreshing.'
};

export function MetadataPanel({
  systems,
  ...props
}: MetadataPanelProps & { systems: readonly SystemDefinition[] }) {
  const model = useMetadata(props);
  return <MetadataPanelView model={model} systems={systems} />;
}

function MetadataPanelView({
  model,
  systems
}: {
  model: MetadataViewModel;
  systems: readonly SystemDefinition[];
}) {
  const {
    entry,
    onClose,
    preferences,
    metadataProviders,
    artworkProviders,
    metadataProviderId,
    artworkProviderId,
    discovery,
    selectMetadataProvider,
    selectArtworkProvider,
    showArtworkSearch,
    toggleArtworkSearch,
    form,
    systemOverride,
    query,
    results,
    catalogueMessage,
    coverQuery,
    covers,
    catalogue,
    catalogueAvailability,
    checkCatalogueStatus,
    catalogueUpdating,
    catalogueProgress,
    busy,
    error,
    notice,
    set,
    setSystemOverride,
    setQuery,
    setCoverQuery,
    search,
    apply,
    refreshCatalogue,
    cancelCatalogueUpdate,
    artwork,
    selectCover,
    save
  } = model;
  return createPortal(
    <div className="metadata-overlay">
      <section
        className="metadata-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Game metadata"
        tabIndex={-1}
      >
        <div className="metadata-heading">
          <div>
            <h2>Game details</h2>
            <small>
              {systemName(systems, entry.systemId)} · {entry.filename}
            </small>
          </div>
          <button className="secondary" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
        {form.artworkId && (
          <img
            className="metadata-cover"
            src={`retro-art://cover/${form.artworkId}`}
            alt={`${form.title} artwork`}
          />
        )}
        <div className="metadata-fields">
          {(['title', 'released', 'developer', 'publisher', 'genre'] as const).map((name) => (
            <label key={name}>
              {name[0].toUpperCase() + name.slice(1)}
              <input
                value={form[name]}
                disabled={busy}
                maxLength={200}
                autoFocus={name === 'title' && preferences.startWith === 'manual'}
                onChange={(event) => set(name, event.target.value)}
              />
            </label>
          ))}
          <label>
            System{' '}
            <select
              value={systemOverride}
              disabled={busy}
              onChange={(event) => setSystemOverride(event.target.value)}
            >
              <option value="">Use directory system ({systemName(systems, entry.sourceSystemId)})</option>
              {systemOverride && !systems.some((system) => system.id === systemOverride) && (
                <option value={systemOverride}>{systemOverride}</option>
              )}
              {systems.map((system) => (
                <option key={system.id} value={system.id}>
                  {system.name}
                </option>
              ))}
            </select>
          </label>
          <p className="metadata-system-hint">
            Changing a ROM’s system moves it to that system in the library, identification and export. Its
            directory does not change.
          </p>
          <label className="metadata-description">
            Description
            <textarea
              value={form.description}
              disabled={busy}
              maxLength={4000}
              rows={4}
              onChange={(event) => set('description', event.target.value)}
            />
          </label>
        </div>
        <button className="primary" disabled={busy || !form.title.trim()} onClick={() => void save()}>
          Save manual metadata
        </button>
        <div className="metadata-search">
          <h3>Find retro-game metadata</h3>
          {discovery.loading && <p role="status">Loading providers…</p>}
          {discovery.error && (
            <p role="alert" className="error">
              {discovery.error}
            </p>
          )}
          <label>
            Metadata provider
            <select
              value={metadataProviderId}
              disabled={busy || !metadataProviders.length}
              onChange={(event) => selectMetadataProvider(event.target.value)}
            >
              {!metadataProviders.length && <option value="">No metadata providers</option>}
              {metadataProviders.map((plugin) => (
                <option key={plugin.id} value={plugin.id}>
                  {plugin.name}
                </option>
              ))}
            </select>
          </label>
          {catalogue && (
            <>
              {catalogueAvailability?.error ? (
                <>
                  <p role="alert" className="error">
                    Could not check catalogue status: {catalogueAvailability.error}
                  </p>
                  <button className="secondary" disabled={busy} onClick={() => void checkCatalogueStatus()}>
                    Check catalogue status
                  </button>
                </>
              ) : (
                <p role="status">
                  {catalogueAvailability?.status
                    ? catalogueStatusMessages[catalogueAvailability.status]
                    : 'Checking catalogue availability…'}
                </p>
              )}
              <button className="secondary" disabled={busy} onClick={() => void refreshCatalogue()}>
                Refresh {catalogue.name} catalogue
              </button>
            </>
          )}
          {catalogueUpdating && (
            <button className="secondary" onClick={cancelCatalogueUpdate}>
              Cancel catalogue update
            </button>
          )}
          {catalogueUpdating && catalogueProgress && <p role="status">{catalogueProgress}</p>}
          {catalogueMessage && <p role="status">{catalogueMessage}</p>}
          <label>
            Game title{' '}
            <input
              value={query}
              disabled={busy}
              autoFocus={preferences.startWith !== 'manual'}
              maxLength={120}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <button
            className="secondary"
            disabled={
              busy ||
              !metadataProviderId ||
              !query.trim() ||
              (!!catalogue && catalogueAvailability?.status !== 'available')
            }
            onClick={() => void search()}
          >
            Search metadata
          </button>
          {results.map((result) => (
            <div className="metadata-result" key={result.id}>
              <span>
                {result.title} {result.released && `(${result.released})`}{' '}
                {result.platform && `— ${result.platform}`}
              </span>
              <button disabled={busy} onClick={() => void apply(result.id)}>
                Use this match
              </button>
            </div>
          ))}
          {results.length > 0 && (
            <p>
              Check the platform and edition before applying a match. Your manually assigned ROM system is
              retained.
            </p>
          )}
          <div className="settings-artwork-heading">
            <h3>Box art</h3>
            <button
              className="secondary"
              type="button"
              aria-expanded={showArtworkSearch}
              onClick={toggleArtworkSearch}
            >
              {showArtworkSearch ? 'Hide search' : 'Show search'}
            </button>
          </div>
          {showArtworkSearch && (
            <>
              <p>
                Search the assigned console's artwork catalogue by game title. Preview real downloadable
                images, then choose the correct region or edition.
              </p>
              <label>
                Artwork provider
                <select
                  value={artworkProviderId}
                  disabled={busy || !artworkProviders.length}
                  onChange={(event) => selectArtworkProvider(event.target.value)}
                >
                  {!artworkProviders.length && <option value="">No artwork providers</option>}
                  {artworkProviders.map((plugin) => (
                    <option key={plugin.id} value={plugin.id}>
                      {plugin.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Artwork title{' '}
                <input
                  value={coverQuery}
                  disabled={busy}
                  maxLength={120}
                  onChange={(event) => setCoverQuery(event.target.value)}
                />
              </label>
              <button
                className="secondary"
                disabled={busy || !artworkProviderId || !coverQuery.trim()}
                onClick={() => void artwork()}
              >
                Find box art
              </button>
              {covers.length > 0 && (
                <div className="artwork-cover-grid" aria-label="Box art search results">
                  {covers.map((cover) => (
                    <div className="artwork-cover-choice" key={cover.artworkId}>
                      <img src={`retro-art://cover/${cover.artworkId}`} alt={cover.title} />
                      <small title={cover.title}>{cover.title}</small>
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => selectCover(cover.artworkId)}
                      >
                        {form.artworkId === cover.artworkId ? 'Selected' : 'Use this cover'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        {notice && (
          <p role="status" className="identity-message">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
    </div>,
    document.body
  );
}
