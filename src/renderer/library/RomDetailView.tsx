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
  const { detail, busy, tab, setTab, editing, setEditing, heading, cover, status, searchOpen, setSearchOpen, closeSearch, cancelSearch, artworkSearch, openArtworkSearch, closeArtworkSearch, cancelArtworkSearch } = useRomDetailView(m);
  if (!detail) {
    return null;
  }
  return (
    <fieldset className="release-panel release-inspector" disabled={busy || m.panel !== null}>
      <div className="release-inspector-heading">
        <h2 ref={heading} tabIndex={-1}>Release details</h2>
        <button aria-label="Close release details" onClick={m.closeDetail}><InspectorIcon name="close" /></button>
      </div>
      <div className="release-summary">
        <div className="release-cover">
          {cover ? <img src={`retro-art://cover/${cover.filename}`} alt="Cover artwork" /> : <span className="inspector-cover-placeholder"><InspectorIcon name="artwork" size={26} />No artwork</span>}
        </div>
        <div>
          <h3>{detail.title}</h3>
          <p>{m.systems.find((system) => system.id === detail.systemId)?.name ?? detail.systemId}</p>
          <span className="release-status" data-status={status}>{status}</span>
        </div>
      </div>
      <nav className="release-tabs" aria-label="Release sections">
        {(['overview', 'files', 'identification', 'artwork'] as const).map((section) => (
          <button key={section} aria-pressed={tab === section} onClick={() => setTab(section)}>
            <InspectorIcon name={section} />
            {section === 'identification' ? 'DAT matches' : section}
          </button>
        ))}
      </nav>
      <section hidden={tab !== 'files'}>
        <div className="inspector-section-heading">
          <h3>Files</h3>
          <span>{m.files.length} {m.files.length === 1 ? 'file' : 'files'}</span>
        </div>
        <ul className="inspector-file-list">
          {m.files.map((f) => (
            <li key={f.id}>
              <InspectorIcon name={/\.(zip|7z|rar)$/i.test(f.filename) ? 'archive' : 'files'} size={20} />
              <div>
                <strong>{f.filename}</strong>
                {f.relativePath !== '.' && f.relativePath && <small>{f.relativePath}</small>}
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
        <div className="inspector-section-heading">
          <h3>DAT matches</h3>
          <span>{m.identity?.comparisons.length ?? 0}</span>
        </div>
        {!m.identity?.comparisons.length && <p>No matching DAT releases found.</p>}
        <div className="inspector-matches">
          {m.identity?.comparisons.map((c) => (
            <article className="inspector-match" key={`${c.datId}-${c.gameId}`}>
              <strong className="inspector-match-title"><InspectorIcon name="identification" size={20} />{c.datName}</strong>
              <div className="inspector-match-release">
                <small>Matched release</small>
                <div>{c.name}</div>
              </div>
              <div className="inspector-section-heading">
                <small>Matched files</small>
                <span>{c.completeness.matched} / {c.completeness.expected}</span>
              </div>
              {c.completeness.expected > 0 && (
                <progress aria-label="Matched files" value={c.completeness.matched} max={c.completeness.expected} />
              )}
              <span className="release-status" data-status={c.confidence === 'verified' ? 'complete' : c.confidence === 'probable' ? 'partial' : 'unknown'}>{c.confidence}</span>
            </article>
          ))}
        </div>
      </section>
      <section hidden={tab !== 'overview'}>
        {!editing && (
          <>
            <dl className="release-metadata">
              <dt>Version</dt><dd>{detail.version ?? 'Unknown'}</dd>
              <dt>Game group</dt><dd>{m.rows.find((row) => row.id === detail.romId)?.gameTitle ?? 'Not grouped'}</dd>
              <dt>Regions</dt><dd>{detail.regions.map((code) => m.references?.regions.find((r) => r.code === code)?.name ?? code).join(', ') || 'Unknown'}</dd>
              <dt>Languages</dt><dd>{detail.languages.map((code) => m.references?.languages.find((r) => r.code === code)?.name ?? code).join(', ') || 'Unknown'}</dd>
              <dt>Release date</dt><dd>{detail.releaseDate ?? 'Unknown'}</dd>
              <dt>Developers</dt><dd>{detail.developers.join(', ') || 'Unknown'}</dd>
              <dt>Publishers</dt><dd>{detail.publishers.join(', ') || 'Unknown'}</dd>
              <dt>Genres</dt><dd>{detail.genres.map((code) => m.references?.genres.find((r) => r.code === code)?.name ?? code).join(', ') || 'Unknown'}</dd>
              <dt>Players</dt><dd>{detail.maxPlayers ?? 'Unknown'}</dd>
            </dl>
            <div className="inspector-description">
              <h3>Description</h3>
              <p>{detail.description ?? 'No description available.'}</p>
            </div>
            <div className="release-actions">
              <button onClick={() => setEditing(true)}><InspectorIcon name="edit" />Edit metadata</button>
              <button onClick={() => setSearchOpen(true)}><InspectorIcon name="search" />Search metadata</button>
            </div>
          </>
        )}
        <div hidden={!editing}>
          <div className="release-form">
            <label>
              Title{' '}
              <input value={detail.title} onChange={(e) => m.changeMetadata({ title: e.target.value })} />
            </label>
            <label>
              Version{' '}
              <input
                value={detail.version ?? ''}
                onChange={(e) => m.changeMetadata({ version: e.target.value || null })}
              />
            </label>
            <label className="release-description">
              Description{' '}
              <textarea
                value={detail.description ?? ''}
                onChange={(e) => m.changeMetadata({ description: e.target.value || null })}
              />
            </label>
            <label>
              Release date{' '}
              <input
                type="date"
                value={detail.releaseDate ?? ''}
                onChange={(e) => m.changeMetadata({ releaseDate: e.target.value || null })}
              />
            </label>
            <label>
              Players{' '}
              <input
                type="number"
                min="1"
                value={detail.maxPlayers ?? ''}
                onChange={(e) =>
                  m.changeMetadata({ maxPlayers: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
            {(['genres', 'regions', 'languages'] as const).map((field) => (
              <label key={field}>
                {field}
                <select
                  multiple
                  value={[...detail[field]]}
                  onChange={(e) =>
                    m.changeMetadata({ [field]: Array.from(e.target.selectedOptions, (o) => o.value) })
                  }
                >
                  {m.references?.[field].map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {(['developers', 'publishers'] as const).map((field) => (
              <label key={field}>
                {field} (semicolon separated)
                <input
                  value={detail[field].join(';')}
                  onChange={(e) => m.changeMetadata({ [field]: e.target.value.split(';') })}
                />
              </label>
            ))}
          </div>
          <button className="primary" onClick={m.saveMetadata}>
            Save metadata
          </button>
        </div>
      </section>
      <section hidden={tab !== 'artwork'}>
        <div className="inspector-section-heading">
          <h3>Artwork</h3>
          <span>{ARTWORK_TYPES.filter((type) => m.artworks.some((a) => a.type === type)).length} of {ARTWORK_TYPES.length} available</span>
        </div>
        <div className="inspector-artwork-grid">
          {ARTWORK_TYPES.map((type) => (
            <article className="inspector-artwork" key={type}>
              <div className="inspector-artwork-preview">
                {m.artworks.some((a) => a.type === type) ? m.artworks.filter((a) => a.type === type).map((a) => (
                  <img key={a.filename} src={`retro-art://cover/${a.filename}`} alt={artworkLabels[type]} />
                )) : (
                  <>
                    <InspectorIcon name={type} size={26} />
                    <small>No artwork</small>
                  </>
                )}
              </div>
              <div className="inspector-artwork-footer">
                <strong>{artworkLabels[type]}</strong>
                {m.settings.metadata.artwork !== 'saved-only' && (
                  <button title={`Search ${artworkLabels[type]}`} aria-label={`Search ${artworkLabels[type]}`} onClick={() => openArtworkSearch(type)}>
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/></svg>
                  </button>
                )}
                {m.artworks.some((a) => a.type === type) && (
                  <button title={`Remove ${artworkLabels[type]}`} aria-label={`Remove ${artworkLabels[type]}`} onClick={() => m.removeArtwork(type)}><InspectorIcon name="close" /></button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
      {artworkSearch && (
        <ArtworkSearchDialog model={m} type={artworkSearch} label={artworkLabels[artworkSearch]} onClose={closeArtworkSearch} onCancel={cancelArtworkSearch} />
      )}
      {searchOpen && (
        <RomProviderDialog
          preferences={m.settings.metadata}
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
