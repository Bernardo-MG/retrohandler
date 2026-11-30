import type { GameMetadata, GameMetadataInput, MetadataCandidate, MetadataTarget } from '../../shared';
import type { RegistryView } from '../components/registry';
import type { MetadataRepository } from '../contracts/persistence';
import type { MetadataProvider, MetadataSearch } from './metadata-provider';

/** Application metadata workflow, independent of Electron and concrete providers. */
export class MetadataService {
  constructor(
    private readonly repository: MetadataRepository,
    private readonly providers: RegistryView<MetadataProvider>
  ) {}

  public search(providerId: string, request: MetadataSearch): MetadataCandidate[] {
    return this.provider(providerId).search(request);
  }

  public save(target: MetadataTarget, metadata: GameMetadataInput): GameMetadata {
    return this.repository.saveMetadata(target.source, target.relativePath, metadata);
  }

  public applyCandidate(providerId: string, target: MetadataTarget, id: number): GameMetadata {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new Error('Invalid metadata candidate.');
    }
    const candidate = this.provider(providerId).getCandidate(id);
    if (!candidate) {
      throw new Error('Metadata candidate was not found.');
    }
    // Omit systemOverride so the repository preserves the user's system assignment.
    return this.save(target, {
      ...candidate,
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
