import type {
  MetadataCatalogueProviderInfo,
  MetadataCatalogueResult
} from '../../contracts/plugins/metadata-catalogue';
import type { RegistryView } from '../components/registry';
import { throwIfCancelled } from '../utils/cancellation';
import type { CatalogueOperationControl, MetadataCatalogueProvider } from './metadata-catalogue-provider';

/** Catalogue execution depends only on the catalogue capability registry. */
export class MetadataCatalogueService {
  private readonly active = new Set<string>();

  constructor(private readonly providers: RegistryView<MetadataCatalogueProvider>) {}

  public list(): MetadataCatalogueProviderInfo[] {
    return this.providers.list().map(({ id, name, downloadInfo, importInfo }) => ({
      id,
      name,
      download: { ...downloadInfo },
      import: { ...importInfo }
    }));
  }

  public fileFormat(id: string): { name: string; extensions: string[] } {
    const { name, extensions } = this.requireProvider(id).fileFormat;
    return { name, extensions: [...extensions] };
  }

  public download(id: string, control: CatalogueOperationControl): Promise<MetadataCatalogueResult> {
    return this.execute(id, control, (provider) => provider.download(control));
  }

  public importFile(
    id: string,
    file: string,
    control: CatalogueOperationControl
  ): Promise<MetadataCatalogueResult> {
    return this.execute(id, control, (provider) => {
      if (typeof file !== 'string' || !file.trim() || file.includes('\0')) {
        throw new Error('A valid catalogue input file is required.');
      }
      return provider.importFile(file, control);
    });
  }

  private requireProvider(id: string): MetadataCatalogueProvider {
    const provider = this.providers.get(id);
    if (!provider) {
      throw new Error(`Unknown metadata catalogue provider: ${id}.`);
    }
    return provider;
  }

  private async execute(
    id: string,
    control: CatalogueOperationControl,
    operation: (provider: MetadataCatalogueProvider) => Promise<MetadataCatalogueResult>
  ): Promise<MetadataCatalogueResult> {
    const provider = this.requireProvider(id);
    if (this.active.has(id)) {
      throw new Error('A metadata catalogue update is already running.');
    }
    this.active.add(id);
    try {
      throwIfCancelled(control.signal);
      return await operation(provider);
    } finally {
      this.active.delete(id);
    }
  }
}
