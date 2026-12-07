import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { CoverChoice, CoverLookup, CoverSearch } from '../../../contracts/plugins/artwork';

export interface ArtworkProvider extends RegistryIdentity {
  findCover(query: CoverLookup): Promise<string | null>;
  searchCovers(query: CoverSearch): Promise<CoverChoice[]>;
}
