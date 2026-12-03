import type { GameMetadata, MetadataTarget } from '../../shared';
import type { RegistryView } from '../components/registry';
import type { MetadataRepository } from '../contracts/persistence';
import { isProviderRecordId } from './provider-record-id';
import type { MetadataProvider } from './metadata-provider';

/** Application metadata workflow, independent of Electron and concrete providers. */
export class MetadataService {
  constructor(
    private readonly repository: MetadataRepository,
    private readonly providers: RegistryView<MetadataProvider>
  ) {}

  public async applyCandidate(providerId: string, target: MetadataTarget, id: string): Promise<GameMetadata> {
    if (!isProviderRecordId(id)) {
      throw new Error('Invalid metadata candidate.');
    }
    const provider = this.providers.require(providerId, `Unknown metadata provider: ${providerId}.`);
    const candidate = await provider.getCandidate(id);
    if (!candidate) {
      throw new Error('Metadata candidate was not found.');
    }
    // Omit systemOverride so the repository preserves the user's system assignment.
    return this.repository.saveMetadata(target.source, target.relativePath, {
      ...candidate,
      provider: provider.id,
      providerId: id,
      artworkId: this.repository.getArtworkId(target.source, target.relativePath)
    });
  }
}
