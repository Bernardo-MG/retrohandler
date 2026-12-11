import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type { CoverChoice, CoverLookup, CoverSearch } from '../../../contracts/plugins/artwork';

export interface ArtworkProvider extends RegistryIdentity {
  getCover(query: CoverLookup): Promise<string | null>;
  search(query: CoverSearch): Promise<CoverChoice[]>;
}
