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

  public static withMetadata(
    state: CollectionDetailState,
    detail: CollectionMetadata
  ): CollectionDetailState {
    if (state.detail?.romId !== detail.romId) {
      return state;
    }
    const sameSearch = state.detail.title === detail.title && state.detail.systemId === detail.systemId;
    return { ...state, detail, candidates: sameSearch ? state.candidates : [] };
  }

  public static withCandidates(
    state: CollectionDetailState,
    searched: CollectionMetadata,
    candidates: ArtworkCandidate[]
  ): CollectionDetailState {
    if (
      state.detail?.romId !== searched.romId ||
      state.detail.systemId !== searched.systemId ||
      state.detail.title !== searched.title
    ) {
      return state;
    }
    return { ...state, candidates };
  }

  public static emptyDetail(): CollectionDetailState {
    return { detail: null, files: [], identity: null, artworks: [], candidates: [] };
  }
}
