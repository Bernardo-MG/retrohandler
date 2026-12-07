import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type {
  MetadataCandidate,
  MetadataSearch,
  ProviderMetadata
} from '../../../contracts/plugins/metadata';

export interface MetadataProvider extends RegistryIdentity {
  search(request: MetadataSearch): MetadataCandidate[] | Promise<MetadataCandidate[]>;
  getCandidate(id: string): ProviderMetadata | null | Promise<ProviderMetadata | null>;
}
