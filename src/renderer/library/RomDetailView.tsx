import { ARTWORK_TYPES } from '../../contracts/metadata/rom-metadata';
import type { useLibraryApp } from './useLibraryApp';

export function RomDetailView({ model: m }: { model: ReturnType<typeof useLibraryApp> }) {
  const { detail, busy } = m;

  if (!detail) {
    return null;
  }
  return (
    <fieldset disabled={busy || m.panel !== null}>
      <legend>Release details</legend>
      <button onClick={m.closeDetail}>Close</button>
      <p>
        {detail.entryName} · {detail.systemId}
      </p>
      <button onClick={() => m.inspect(detail.romId)}>Inspect files</button>
      <button onClick={() => m.relocate(detail.romId, detail.entryName)}>Relocate directory</button>
      <ul>
        {m.files.map((f) => (
          <li key={f.id}>
            {f.relativePath}/{f.filename} — {f.availability}, {f.inspectionStatus}
          </li>
        ))}
      </ul>
      <p>
        {m.identity?.status} · {m.identity?.completeness?.status ?? 'unknown'}
      </p>
      {m.identity?.comparisons.map((c) => (
        <p key={c.gameId}>
          {c.datName}: {c.name} — {c.confidence}, {c.completeness.matched}/{c.completeness.expected}
        </p>
      ))}
      <label>
        Title <input value={detail.title} onChange={(e) => m.changeMetadata({ title: e.target.value })} />
      </label>
      <label>
        Version{' '}
        <input
          value={detail.version ?? ''}
          onChange={(e) => m.changeMetadata({ version: e.target.value || null })}
        />
      </label>
      <label>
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
          onChange={(e) => m.changeMetadata({ maxPlayers: e.target.value ? Number(e.target.value) : null })}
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
      <button onClick={m.saveMetadata}>Save metadata</button>
      <h3>Artwork</h3>
      {ARTWORK_TYPES.map((type) => (
        <div key={type}>
          {type}{' '}
          {m.settings.metadata.artwork !== 'saved-only' && (
            <button onClick={() => m.findArtwork(type)}>Search</button>
          )}
          {m.artworks
            .filter((a) => a.type === type)
            .map((a) => (
              <span key={a.filename}>
                <img width="80" src={`retro-art://cover/${a.filename}`} alt={type} />
                <button onClick={() => m.removeArtwork(type)}>Remove</button>
              </span>
            ))}
        </div>
      ))}
      {m.candidates.map((c) => (
        <button key={`${c.type}-${c.filename}`} onClick={() => m.assignArtwork(c)}>
          <img width="80" src={`retro-art://cover/${c.filename}`} alt="" />
          {c.title}
        </button>
      ))}
    </fieldset>
  );
}
