import type {
  MetadataCandidate,
  MetadataSearch,
  ProviderMetadata
} from '../../../../contracts/plugins/metadata';
import type { LaunchBoxRepository } from '../../../contracts/persistence';
import type { MetadataProvider } from '../../capabilities/metadata-provider';

/** Access the imported offline catalogue without depending on SQLite. */
export class LaunchBoxProvider implements MetadataProvider {
  public readonly id = 'launchbox';
  public readonly name = 'LaunchBox';

  constructor(
    private readonly catalogue: Pick<LaunchBoxRepository, 'searchLaunchBox' | 'getLaunchBoxGame'>
  ) {}

  public async search(request: MetadataSearch): Promise<MetadataCandidate[]> {
    return this.catalogue.searchLaunchBox(request.query, request.system).map((candidate) => ({
      ...candidate,
      id: String(candidate.id)
    }));
  }

  public async getCandidate(id: string): Promise<ProviderMetadata | null> {
    const numericId = Number(id);
    if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(numericId)) {
      return null;
    }
    const game = this.catalogue.getLaunchBoxGame(numericId);
    if (!game) {
      return null;
    }
    return {
      title: game.title,
      description: game.description,
      released: game.released,
      developer: game.developer,
      publisher: game.publisher,
      genre: game.genre,
      providerSlug: null
    };
  }
}
