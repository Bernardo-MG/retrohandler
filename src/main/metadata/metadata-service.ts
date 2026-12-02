import type { GameMetadata, GameMetadataInput, MetadataCandidate, MetadataTarget } from '../../shared';
import type { RegistryView } from '../components/registry';
import type { MetadataRepository } from '../contracts/persistence';
import { isProviderRecordId } from './provider-record-id';
import type { MetadataProvider, MetadataSearch } from './metadata-provider';

/** Application metadata workflow, independent of Electron and concrete providers. */
export class MetadataService {
  constructor(
    private readonly repository: MetadataRepository,
    private readonly providers: RegistryView<MetadataProvider>
  ) {}

  public async search(providerId: string, request: MetadataSearch): Promise<MetadataCandidate[]> {
    return this.provider(providerId).search(request);
  }

  public save(target: MetadataTarget, metadata: GameMetadataInput): GameMetadata {
    return this.repository.saveMetadata(target.source, target.relativePath, metadata);
  }

  public async applyCandidate(providerId: string, target: MetadataTarget, id: string): Promise<GameMetadata> {
    if (!isProviderRecordId(id)) {
      throw new Error('Invalid metadata candidate.');
    }
    const provider = this.provider(providerId);
    const candidate = await provider.getCandidate(id);
    if (!candidate) {
      throw new Error('Metadata candidate was not found.');
    }
    // Omit systemOverride so the repository preserves the user's system assignment.
    return this.save(target, {
      ...candidate,
      provider: provider.id,
      providerId: id,
      artworkId: this.repository.getArtworkId(target.source, target.relativePath)
    });
  }

  private provider(id: string): MetadataProvider {
    const provider = this.providers.get(id);
    if (!provider) {
      throw new Error(`Unknown metadata provider: ${id}.`);
    }
    return provider;
  }
}
