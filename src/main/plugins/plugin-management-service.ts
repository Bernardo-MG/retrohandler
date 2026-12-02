import type {
  ArtworkProviderInfo,
  ExporterInfo,
  MetadataProviderInfo,
  PluginCapability,
  PluginConfigurationSnapshot,
  PluginInfo,
  PluginMappings
} from '../../contracts/plugins/contracts';
import type { RegistryView } from '../components/registry';
import type { PluginActionService } from './plugin-action-service';
import type { PluginConfigurationStore } from './plugin-configuration-store';

type NamedCapability = { readonly id: string; readonly name: string };
type CapabilityRegistries = Readonly<Record<PluginCapability, RegistryView<NamedCapability>>>;

type TypedMappingConfiguration<T extends PluginMappings> = {
  readonly label: string;
  readonly validate: (value: unknown) => T;
  readonly store: Pick<PluginConfigurationStore<T>, 'snapshot' | 'save' | 'reset' | 'warning'>;
};

type MappingConfiguration =
  | ({ readonly kind: 'single' } & TypedMappingConfiguration<Readonly<Record<string, string>>>)
  | ({ readonly kind: 'multiple' } & TypedMappingConfiguration<Readonly<Record<string, readonly string[]>>>);

/** A read-only discovery projection plus access to explicitly supplied configuration stores. */
export class PluginManagementService {
  constructor(
    private readonly registries: CapabilityRegistries,
    private readonly configurations: Readonly<Record<string, MappingConfiguration>>,
    private readonly actions?: Pick<PluginActionService, 'list'>
  ) {}

  public listExporters(): ExporterInfo[] {
    return this.registries.export.list().map(({ id, name }) => ({
      id,
      name,
      configurable: Object.hasOwn(this.configurations, id)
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
            configurable: Object.hasOwn(this.configurations, entry.id),
            ...(actions.length ? { actions } : {})
          });
        }
      }
    }
    return [...plugins.values()];
  }

  public getConfiguration(id: string): PluginConfigurationSnapshot {
    const configuration = this.configuration(id);
    return this.snapshot(id, configuration, configuration.store.snapshot());
  }

  public saveConfiguration(id: string, value: unknown): PluginConfigurationSnapshot {
    const configuration = this.configuration(id);
    if (configuration.store.warning) {
      throw new Error(configuration.store.warning);
    }
    if (configuration.kind === 'single') {
      return this.snapshot(id, configuration, configuration.store.save(configuration.validate(value)));
    }
    return this.snapshot(id, configuration, configuration.store.save(configuration.validate(value)));
  }

  public resetConfiguration(id: string): PluginConfigurationSnapshot {
    const configuration = this.configuration(id);
    return this.snapshot(id, configuration, configuration.store.reset());
  }

  private configuration(id: string): MappingConfiguration {
    if (!Object.values(this.registries).some((registry) => registry.get(id))) {
      throw new Error(`Unknown plugin: ${id}.`);
    }
    if (!Object.hasOwn(this.configurations, id)) {
      throw new Error(`Plugin ${id} has no editable configuration.`);
    }
    return this.configurations[id];
  }

  private snapshot(
    id: string,
    configuration: MappingConfiguration,
    mappings: PluginMappings
  ): PluginConfigurationSnapshot {
    return {
      pluginId: id,
      kind: configuration.kind,
      label: configuration.label,
      mappings,
      warning: configuration.store.warning
    };
  }
}
