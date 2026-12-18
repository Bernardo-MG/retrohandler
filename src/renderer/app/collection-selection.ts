import type { CollectionMetadata, RomArtwork, ArtworkCandidate } from '../../contracts/collection-metadata';
import type { CollectionFileDetails } from '../../contracts/collection';
import type { CollectionIdentification } from '../../contracts/collection-identification';

export interface CollectionDetailState {
  detail: CollectionMetadata | null;
  files: CollectionFileDetails[];
  identity: CollectionIdentification | null;
  artworks: RomArtwork[];
  candidates: ArtworkCandidate[];
}

export class CollectionSelection {
  public static afterRemoval(
    state: CollectionDetailState,
    removed: readonly string[]
  ): CollectionDetailState {
    if (!state.detail || !removed.includes(state.detail.romId)) {
      return state;
    }
    return this.emptyDetail();
  }

  public static emptyDetail(): CollectionDetailState {
    return { detail: null, files: [], identity: null, artworks: [], candidates: [] };
  }
}
