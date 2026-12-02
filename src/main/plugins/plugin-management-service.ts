import type {
  ArtworkProviderInfo,
  ExporterInfo,
  MetadataProviderInfo,
  PluginCapability,
  PluginConfigurationSnapshot,
  PluginInfo
} from '../../contracts/plugins/contracts';
import type { RegistryView } from '../components/registry';
import type { PluginActionService } from './plugin-action-service';
import type { PluginConfiguration } from './plugin-configuration';

type NamedCapability = { readonly id: string; readonly name: string };
type CapabilityRegistries = Readonly<Record<PluginCapability, RegistryView<NamedCapability>>>;

/** Discovery projection with temporary configuration forwarding for the desktop API. */
export class PluginManagementService {
  constructor(
    private readonly registries: CapabilityRegistries,
    private readonly configurations: RegistryView<PluginConfiguration>,
    private readonly actions?: Pick<PluginActionService, 'list'>
  ) {}

  public listExporters(): ExporterInfo[] {
    return this.registries.export.list().map(({ id, name }) => ({
      id,
      name,
      configurable: this.configurations.get(id) !== undefined
    }));
  }

  public listMetadataProviders(): MetadataProviderInfo[] {
    return this.registries.metadata.list().map(({ id, name }) => {
      const actions = this.actions?.list(id) ?? [];
      return { id, name, ...(actions.length ? { actions } : {}) };
    });
  }

  public listArtworkProviders(): ArtworkProviderInfo[] {
    return this.registries.artwork.list().map(({ id, name }) => ({ id, name }));
  }

  public list(): PluginInfo[] {
    const plugins = new Map<string, PluginInfo>();
    const capabilities: readonly PluginCapability[] = ['metadata', 'artwork', 'export'];
    for (const capability of capabilities) {
      for (const entry of this.registries[capability].list()) {
        const existing = plugins.get(entry.id);
        if (existing) {
          existing.capabilities.push(capability);
        } else {
          const actions = this.actions?.list(entry.id) ?? [];
          plugins.set(entry.id, {
            id: entry.id,
            name: entry.name,
            capabilities: [capability],
            configurable: this.configurations.get(entry.id) !== undefined,
            ...(actions.length ? { actions } : {})
          });
        }
      }
    }
    return [...plugins.values()];
  }

  public getConfiguration(id: string): PluginConfigurationSnapshot {
    return this.configuration(id).snapshot();
  }

  public saveConfiguration(id: string, value: unknown): PluginConfigurationSnapshot {
    return this.configuration(id).save(value);
  }

  public resetConfiguration(id: string): PluginConfigurationSnapshot {
    return this.configuration(id).reset();
  }

  private configuration(id: string): PluginConfiguration {
    const configuration = this.configurations.get(id);
    if (!configuration) {
      throw new Error(`Plugin ${id} has no editable configuration.`);
    }
    return configuration;
  }
}
