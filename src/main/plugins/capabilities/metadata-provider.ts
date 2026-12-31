import type { RegistryIdentity } from '../../../contracts/registry-identity';
import type {
  MetadataCandidate,
  MetadataSearch,
  MetadataSearchProgress,
  ProviderMetadata
} from '../../../contracts/plugins/metadata';

export interface MetadataProvider extends RegistryIdentity {
  prepareSearch?(
    signal: AbortSignal,
    reportProgress?: (progress: MetadataSearchProgress) => void,
    backgroundSignal?: AbortSignal
  ): Promise<void>;
  search(request: MetadataSearch): MetadataCandidate[] | Promise<MetadataCandidate[]>;
  getMetadata(id: string): ProviderMetadata | null | Promise<ProviderMetadata | null>;
}
