import type { RegistryView } from '../components/registry';
import type { ArtworkProvider, CoverChoice, CoverLookup, CoverSearch } from './artwork-provider';

/** Application artwork workflow, independent of concrete providers. */
export class ArtworkService {
  constructor(private readonly providers: RegistryView<ArtworkProvider>) {}

  public async findCover(providerId: string, query: CoverLookup): Promise<string | null> {
    return this.provider(providerId).findCover(query);
  }

  public async searchCovers(providerId: string, query: CoverSearch): Promise<CoverChoice[]> {
    return this.provider(providerId).searchCovers(query);
  }

  private provider(id: string): ArtworkProvider {
    const provider = this.providers.get(id);
    if (!provider) {
      throw new Error(`Unknown artwork provider: ${id}.`);
    }
    return provider;
  }
}
