import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { ArtworkType } from '../../../domain/model/rom-artwork';
import type { CoverChoice, CoverLookup, CoverSearch } from '../../../contracts/plugins/artwork';

export interface ArtworkProvider extends RegistryIdentity {
  /** Only explicitly supported types are offered by the collection artwork workflow. */
  readonly artworkTypes?: readonly ArtworkType[];
  getCover(query: CoverLookup, signal?: AbortSignal): Promise<string | null>;
  search(query: CoverSearch): Promise<CoverChoice[]>;
}
