import type { GameMetadataInput, MetadataCandidate } from '../../shared';

export type MetadataSearch = { query: string; system: string };
export type ProviderMetadata = Omit<
  GameMetadataInput,
  'artworkId' | 'systemOverride' | 'provider' | 'providerId'
>;

export interface MetadataProvider {
  readonly id: string;
  readonly name: string;

  search(request: MetadataSearch): Promise<MetadataCandidate[]>;
  getCandidate(id: string): Promise<ProviderMetadata | null>;
}
