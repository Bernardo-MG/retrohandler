import type {
  MetadataCandidate,
  MetadataSearch,
  ProviderMetadata
} from '../../../contracts/plugins/metadata';

export interface MetadataProvider {
  readonly id: string;
  readonly name: string;

  search(request: MetadataSearch): MetadataCandidate[] | Promise<MetadataCandidate[]>;
  getCandidate(id: string): ProviderMetadata | null | Promise<ProviderMetadata | null>;
}
