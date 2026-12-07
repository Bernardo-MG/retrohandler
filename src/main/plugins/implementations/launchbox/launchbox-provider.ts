import type {
  MetadataCandidate,
  MetadataSearch,
  ProviderMetadata
} from '../../../../contracts/plugins/metadata';
import type { LaunchBoxRepository } from '../../../contracts/persistence';
import type { MetadataProvider } from '../../capabilities';
import { launchBoxIdentity } from '../../identities';

/** Retrieves metadata from the published LaunchBox catalogue. */
export class LaunchBoxProvider implements MetadataProvider {
  public readonly id = launchBoxIdentity.id;
  public readonly name = launchBoxIdentity.name;

  constructor(
    private readonly catalogue: Pick<LaunchBoxRepository, 'searchLaunchBox' | 'getLaunchBoxGame'>
  ) {}

  public search(request: MetadataSearch): MetadataCandidate[] {
    return this.catalogue.searchLaunchBox(request.query, request.system).map((candidate) => ({
      ...candidate,
      id: String(candidate.id)
    }));
  }

  public getCandidate(id: string): ProviderMetadata | null {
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
