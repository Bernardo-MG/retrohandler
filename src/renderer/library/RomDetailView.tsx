import { useEffect, useRef, useState } from 'react';
import { ARTWORK_TYPES } from '../../contracts/metadata/rom-metadata';
import type { useLibraryApp } from './useLibraryApp';

export function RomDetailView({ model: m }: { model: ReturnType<typeof useLibraryApp> }) {
  const { detail, busy } = m;
  const [tab, setTab] = useState<'overview' | 'files' | 'identification' | 'artwork'>('overview');
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLLegendElement>(null);
  const releaseId = detail?.romId;
  const focusedRelease = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!releaseId) {
      focusedRelease.current = undefined;
    } else if (!busy && focusedRelease.current !== releaseId) {
      heading.current?.focus();
      focusedRelease.current = releaseId;
    }
  }, [releaseId, busy]);

  if (!detail) {
    return null;
  }
  return (
    <fieldset className="release-panel" disabled={busy || m.panel !== null}>
      <legend ref={heading} tabIndex={-1}>
        Release details
      </legend>
      <div className="release-actions">
        <button onClick={m.closeDetail}>Close</button>
        <p>
          {detail.entryName} · {detail.systemId}
        </p>
        <button onClick={() => m.inspect(detail.romId)}>Inspect files</button>
        <button onClick={() => m.relocate(detail.romId, detail.entryName)}>Relocate directory</button>
      </div>
      <nav className="release-tabs" aria-label="Release sections">
        {(['overview', 'files', 'identification', 'artwork'] as const).map((section) => (
          <button key={section} aria-pressed={tab === section} onClick={() => setTab(section)}>
            {section}
          </button>
        ))}
      </nav>
      <section hidden={tab !== 'files'}>
        <ul className="release-files">
          {m.files.map((f) => (
            <li key={f.id}>
              {f.relativePath}/{f.filename} — {f.availability}, {f.inspectionStatus}
            </li>
          ))}
        </ul>
      </section>
      <section hidden={tab !== 'identification'}>
        <p>
          {m.identity?.status} · {m.identity?.completeness?.status ?? 'unknown'}
        </p>
        {m.identity?.comparisons.map((c) => (
          <p key={c.gameId}>
            {c.datName}: {c.name} — {c.confidence}, {c.completeness.matched}/{c.completeness.expected}
          </p>
        ))}
      </section>
      <section hidden={tab !== 'overview'}>
        <h3>{detail.title}</h3>
        {!editing && (
          <>
            <p>{detail.description ?? 'No description'}</p>
            <p>Release date: {detail.releaseDate ?? 'Unknown'}</p>
            <p>Developers: {detail.developers.join(', ') || 'Unknown'}</p>
            <p>Publishers: {detail.publishers.join(', ') || 'Unknown'}</p>
            <button onClick={() => setEditing(true)}>Edit metadata</button>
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
        <h3>Artwork</h3>
        <div className="release-artwork">
          {ARTWORK_TYPES.map((type) => (
            <div className="release-artwork-card" key={type}>
              {type}{' '}
              {m.settings.metadata.artwork !== 'saved-only' && (
                <button onClick={() => m.findArtwork(type)}>Search</button>
              )}
              {m.artworks
                .filter((a) => a.type === type)
                .map((a) => (
                  <span className="release-artwork-item" key={a.filename}>
                    <img width="80" src={`retro-art://cover/${a.filename}`} alt={type} />
                    <button onClick={() => m.removeArtwork(type)}>Remove</button>
                  </span>
                ))}
            </div>
          ))}
        </div>
        {m.candidates.length > 0 && (
          <>
            <h3>Artwork candidates</h3>
            <div className="release-artwork">
              {m.candidates.map((c) => (
                <button
                  className="release-artwork-card"
                  key={`${c.type}-${c.filename}`}
                  onClick={() => m.assignArtwork(c)}
                >
                  <img src={`retro-art://cover/${c.filename}`} alt="" />
                  {c.title}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </fieldset>
  );
}
