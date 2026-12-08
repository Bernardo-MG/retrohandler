import React from 'react';
import { Gamepad2 } from 'lucide-react';
import type { LibraryEntry, LibraryPage } from '../../../shared';
import { Pagination } from './Pagination';
interface Props {
  systemName: (id: string) => string;
  page: LibraryPage;
  offset: number;
  limit: number;
  loading: boolean;
  changeOffset(offset: number): void;
  onSelect(entry: LibraryEntry): void;
}
export function LibraryGallery({ page, offset, limit, loading, changeOffset, onSelect, systemName }: Props) {
  return (
    <>
      <div className="game-gallery">
        {page.items.map((game) => (
          <div className="game-select-card" key={game.id}>
            <button className="game-card" onClick={() => onSelect(game)}>
              {game.metadata?.artworkId ? (
                <img loading="lazy" src={`retro-art://cover/${game.metadata.artworkId}`} alt="" />
              ) : (
                <span className="game-card-placeholder">
                  <Gamepad2 size={34} />
                </span>
              )}
              <strong>{game.metadata?.title || game.identifiedTitle || game.name}</strong>
              <small>{systemName(game.systemId)}</small>
            </button>
          </div>
        ))}
      </div>
      {page.total === 0 && <p className="empty-small">No matching games.</p>}
      <Pagination
        gallery
        total={page.total}
        offset={offset}
        limit={limit}
        loading={loading}
        changeOffset={changeOffset}
      />
    </>
  );
}
