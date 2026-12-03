import type { MetadataCatalogueResult } from '../../contracts/plugins/metadata-catalogue';
import type { RegistryView } from '../components/registry';
import { throwIfCancelled } from '../utils/cancellation';
import type { CatalogueOperationControl, MetadataCatalogueProvider } from './metadata-catalogue-provider';

/** Catalogue execution depends only on the catalogue capability registry. */
export class MetadataCatalogueService {
  private readonly active = new Set<string>();

  constructor(private readonly providers: RegistryView<MetadataCatalogueProvider>) {}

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

  private async execute(
    id: string,
    control: CatalogueOperationControl,
    operation: (provider: MetadataCatalogueProvider) => Promise<MetadataCatalogueResult>
  ): Promise<MetadataCatalogueResult> {
    const provider = this.providers.require(id, `Unknown metadata catalogue provider: ${id}.`);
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
