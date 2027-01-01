import { LaunchPathsDialog } from './LaunchPathsDialog';
import { DatValidationView } from './DatValidationView';
import { MetadataEditDialog } from './MetadataEditDialog';
import { InspectorIcon } from './InspectorIcon';
import { ARTWORK_TYPES, type ArtworkType } from '../../contracts/metadata/rom-metadata';
import type { useLibraryApp } from './useLibraryApp';

import { ArtworkSearchDialog } from './ArtworkSearchDialog';
import { RomProviderDialog } from './RomProviderDialog';
import { useRomDetailView } from './useRomDetailView';

const artworkLabels: Record<ArtworkType, string> = {
  boxart: 'Box art',
  screenshot: 'Screenshot',
  title_screen: 'Title screen',
  logo: 'Logo',
  fanart: 'Fan art',
  mix: 'Mixed artwork'
};

export function RomDetailView({ model: m }: { model: ReturnType<typeof useLibraryApp> }) {
  const {
    detail,
    busy,
    tab,
    setTab,
    editing,
    setEditing,
    launchEditing,
    setLaunchEditing,
    heading,
    cover,
    status,
    searchOpen,
    setSearchOpen,
    closeSearch,
    cancelSearch,
    artworkSearch,
    openArtworkSearch,
    closeArtworkSearch,
    cancelArtworkSearch
  } = useRomDetailView(m);
  if (!detail) {
    return null;
  }
  return (
    <fieldset className="release-panel release-inspector" disabled={busy || m.panel !== null}>
      <div className="release-inspector-heading">
        <h2 ref={heading} tabIndex={-1}>
          Release details
        </h2>
        <button aria-label="Close release details" onClick={m.closeDetail}>
          <InspectorIcon name="close" />
        </button>
      </div>
      <div className="release-summary">
        <div className="release-cover">
          {cover ? (
            <img src={`retro-art://cover/${cover.filename}`} alt="Cover artwork" />
          ) : (
            <span className="inspector-cover-placeholder">
              <InspectorIcon name="artwork" size={26} />
              No artwork
            </span>
          )}
        </div>
        <div>
          <h3>{detail.title}</h3>
          <p>{m.systems.find((system) => system.id === detail.systemId)?.name ?? detail.systemId}</p>
          <span className="release-status" data-status={status}>
            {status}
          </span>
        </div>
      </div>
      <nav className="release-tabs" aria-label="Release sections">
        {(['overview', 'files', 'identification', 'artwork'] as const).map((section) => (
          <button key={section} aria-pressed={tab === section} onClick={() => setTab(section)}>
            <InspectorIcon name={section} />
            {section === 'identification' ? 'DAT validation' : section === 'files' ? 'Launch paths' : section}
          </button>
        ))}
      </nav>
      <section hidden={tab !== 'files'}>
        <div className="inspector-section-heading">
          <h3>Entry points</h3>
          <button onClick={() => setLaunchEditing(true)}>
            <InspectorIcon name="edit" /> Edit launch paths
          </button>
        </div>
        {!m.entryPoints.length && <p>No entry points selected.</p>}
        <ul className="inspector-launch-list">
          {m.entryPoints.map((entry) => (
            <li key={entry.id}>
              <div>
                {entry.relativePath}
                {entry.label && <small>{entry.label}</small>}
              </div>
            </li>
          ))}
        </ul>
        <h3>Disks</h3>
        {!m.disks.length && <p>No disks selected.</p>}
        <ul className="inspector-launch-list">
          {m.disks.map((disk) => (
            <li key={disk.id}>
              <div>
                {disk.relativePath}
                <small>
                  {[
                    disk.label,
                    disk.number !== null ? `Disk ${disk.number}` : null,
                    disk.side ? `Side ${disk.side}` : null,
                    disk.order !== null ? `Order ${disk.order}` : 'Outside launch sequence'
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
            </li>
          ))}
        </ul>
        {m.rows.find((row) => row.id === detail.romId)?.path && (
          <div className="inspector-directory">
            <strong>Directory</strong>
            <p>{m.rows.find((row) => row.id === detail.romId)?.path}</p>
          </div>
        )}
      </section>
      <section hidden={tab !== 'identification'}>
        <DatValidationView
          catalogues={m.dats.filter((dat) => dat.systemId === detail.systemId)}
          validation={m.validation}
          busy={m.busy}
          onValidate={(datId) => void m.validateCartridge(detail.romId, datId)}
        />
      </section>
      <section hidden={tab !== 'overview'}>
        <dl className="release-metadata">
          <dt>Version</dt>
          <dd>{detail.version ?? 'Unknown'}</dd>
          <dt>Game group</dt>
          <dd>{m.rows.find((row) => row.id === detail.romId)?.gameTitle ?? 'Not grouped'}</dd>
          <dt>Regions</dt>
          <dd>
            {detail.regions
              .map((code) => m.references?.regions.find((r) => r.code === code)?.name ?? code)
              .join(', ') || 'Unknown'}
          </dd>
          <dt>Languages</dt>
          <dd>
            {detail.languages
              .map((code) => m.references?.languages.find((r) => r.code === code)?.name ?? code)
              .join(', ') || 'Unknown'}
          </dd>
          <dt>Release date</dt>
          <dd>{detail.releaseDate ?? 'Unknown'}</dd>
          <dt>Developers</dt>
          <dd>{detail.developers.join(', ') || 'Unknown'}</dd>
          <dt>Publishers</dt>
          <dd>{detail.publishers.join(', ') || 'Unknown'}</dd>
          <dt>Genres</dt>
          <dd>
            {detail.genres
              .map((code) => m.references?.genres.find((r) => r.code === code)?.name ?? code)
              .join(', ') || 'Unknown'}
          </dd>
          <dt>Players</dt>
          <dd>{detail.maxPlayers ?? 'Unknown'}</dd>
        </dl>
        <div className="inspector-description">
          <h3>Description</h3>
          <p>{detail.description ?? 'No description available.'}</p>
        </div>
        <div className="release-actions">
          <button onClick={() => setEditing(true)}>
            <InspectorIcon name="edit" />
            Edit metadata
          </button>
          <button onClick={() => setSearchOpen(true)}>
            <InspectorIcon name="search" />
            Search metadata
          </button>
        </div>
      </section>
      <section hidden={tab !== 'artwork'}>
        <div className="inspector-section-heading">
          <h3>Artwork</h3>
          <span>
            {ARTWORK_TYPES.filter((type) => m.artworks.some((a) => a.type === type)).length} of{' '}
            {ARTWORK_TYPES.length} available
          </span>
        </div>
        <div className="inspector-artwork-grid">
          {ARTWORK_TYPES.map((type) => (
            <article className="inspector-artwork" key={type}>
              <div className="inspector-artwork-preview">
                {m.artworks.some((a) => a.type === type) ? (
                  m.artworks
                    .filter((a) => a.type === type)
                    .map((a) => (
                      <img
                        key={a.filename}
                        src={`retro-art://cover/${a.filename}`}
                        alt={artworkLabels[type]}
                      />
                    ))
                ) : (
                  <>
                    <InspectorIcon name={type} size={26} />
                    <small>No artwork</small>
                  </>
                )}
              </div>
              <div className="inspector-artwork-footer">
                <strong>{artworkLabels[type]}</strong>
                <button
                  title={`Search ${artworkLabels[type]}`}
                  aria-label={`Search ${artworkLabels[type]}`}
                  onClick={() => openArtworkSearch(type)}
                >
                  <svg
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m16 16 5 5" />
                  </svg>
                </button>
                {m.artworks.some((a) => a.type === type) && (
                  <button
                    title={`Remove ${artworkLabels[type]}`}
                    aria-label={`Remove ${artworkLabels[type]}`}
                    onClick={() => m.removeArtwork(type)}
                  >
                    <InspectorIcon name="close" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
      {launchEditing && (
        <LaunchPathsDialog
          key={detail.romId}
          entryPoints={m.entryPoints}
          disks={m.disks}
          directory={m.rows.find((row) => row.id === detail.romId)?.path}
          busy={m.busy}
          error={m.error}
          choosePaths={() => m.chooseLaunchPaths(detail.romId)}
          savePaths={(entries, disks) => m.saveLaunchPaths(detail.romId, entries, disks)}
          onClose={() => setLaunchEditing(false)}
        />
      )}
      {editing && (
        <MetadataEditDialog key={detail.romId} model={m} detail={detail} onClose={() => setEditing(false)} />
      )}
      {artworkSearch && (
        <ArtworkSearchDialog
          model={m}
          type={artworkSearch}
          label={artworkLabels[artworkSearch]}
          onClose={closeArtworkSearch}
          onCancel={cancelArtworkSearch}
        />
      )}
      {searchOpen && (
        <RomProviderDialog
          references={m.references}
          detail={detail}
          systemId={m.query.systemId}
          busy={busy}
          onApply={m.applyMetadata}
          onEnrich={m.enrich}
          onClose={closeSearch}
          onCancel={cancelSearch}
        />
      )}
    </fieldset>
  );
}
