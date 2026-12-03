import type {
  MetadataCandidate,
  MetadataSearch,
  ProviderMetadata
} from '../../../../contracts/plugins/metadata';
import type { LaunchBoxRepository } from '../../../contracts/persistence';
import type { MetadataCatalogueResult } from '../../../../contracts/plugins/metadata-catalogue';
import type { ArchiveReader } from '../../../components/archives';
import { HttpClient } from '../../../components/http/http-client';
import type {
  CatalogueOperationControl,
  MetadataCatalogueManager,
  MetadataProvider
} from '../../capabilities';
import { LaunchBoxCatalogueImporter } from './launchbox-catalogue-importer';
import { LaunchBoxCatalogueUpdater } from './launchbox-catalogue-updater';
import { launchBoxIdentity } from './launchbox-configuration';

/** Owns LaunchBox metadata retrieval and catalogue management without depending on SQLite. */
export class LaunchBoxProvider implements MetadataProvider, MetadataCatalogueManager {
  public readonly id = launchBoxIdentity.id;
  public readonly name = launchBoxIdentity.name;
  public readonly fileFormat = { name: 'LaunchBox Metadata XML', extensions: ['xml'] };
  private readonly updater: LaunchBoxCatalogueUpdater;

  constructor(
    private readonly catalogue: LaunchBoxRepository,
    archive: ArchiveReader,
    http = new HttpClient()
  ) {
    this.updater = new LaunchBoxCatalogueUpdater(new LaunchBoxCatalogueImporter(catalogue), archive, http);
  }

  public download(control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    return this.updater.download(control);
  }

  public importFile(file: string, control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    return this.updater.importFile(file, control);
  }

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
