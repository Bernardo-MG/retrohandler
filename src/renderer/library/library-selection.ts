import type {
  RomMetadataDetails,
  RomArtworkData,
  ArtworkCandidate
} from '../../contracts/metadata/rom-metadata';
import type { RomFileDetails } from '../../contracts/library/rom-file-details';
import type { Identification } from '../../contracts/identification';

export interface RomDetailState {
  detail: RomMetadataDetails | null;
  files: RomFileDetails[];
  identity: Identification | null;
  artworks: RomArtworkData[];
  candidates: ArtworkCandidate[];
}

export class LibrarySelection {

  // Public methods

  public static afterRemoval(state: RomDetailState, removed: readonly string[]): RomDetailState {
    if (!state.detail || !removed.includes(state.detail.romId)) {
      return state;
    }
    return this.emptyDetail();
  }

  public static emptyDetail(): RomDetailState {
    return { detail: null, files: [], identity: null, artworks: [], candidates: [] };
  }

  public static withCandidates(
    state: RomDetailState,
    searched: RomMetadataDetails,
    candidates: ArtworkCandidate[]
  ): RomDetailState {
    if (
      state.detail?.romId !== searched.romId ||
      state.detail.systemId !== searched.systemId ||
      state.detail.title !== searched.title
    ) {
      return state;
    }
    return { ...state, candidates };
  }

  public static withMetadata(state: RomDetailState, detail: RomMetadataDetails): RomDetailState {
    if (state.detail?.romId !== detail.romId) {
      return state;
    }
    const sameSearch = state.detail.title === detail.title && state.detail.systemId === detail.systemId;
    return { ...state, detail, candidates: sameSearch ? state.candidates : [] };
  }

}
