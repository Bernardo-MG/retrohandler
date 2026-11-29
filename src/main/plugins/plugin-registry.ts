import type { MetadataProvider } from '../metadata/metadata-provider';
import type { ArtworkProvider } from '../metadata/artwork-provider';
import type { Exporter } from '../export/exporter';

/** Explicit registration and discovery, independent of concrete integrations. */
export class PluginRegistry {
  private readonly metadata = new Map<string, MetadataProvider>();
  private readonly artwork = new Map<string, ArtworkProvider>();
  private readonly exportTargets = new Map<string, Exporter>();

  public registerMetadataProvider(provider: MetadataProvider): void {
    this.register(this.metadata, provider);
  }

  public registerArtworkProvider(provider: ArtworkProvider): void {
    this.register(this.artwork, provider);
  }

  public registerExporter(exporter: Exporter): void {
    this.register(this.exportTargets, exporter);
  }

  public getMetadataProvider(id: string): MetadataProvider | undefined {
    return this.metadata.get(id);
  }

  public getArtworkProvider(id: string): ArtworkProvider | undefined {
    return this.artwork.get(id);
  }

  public getExporter(id: string): Exporter | undefined {
    return this.exportTargets.get(id);
  }

  public metadataProviders(): readonly MetadataProvider[] {
    return [...this.metadata.values()];
  }

  public artworkProviders(): readonly ArtworkProvider[] {
    return [...this.artwork.values()];
  }

  public exporters(): readonly Exporter[] {
    return [...this.exportTargets.values()];
  }

  private register<T extends { readonly id: string; readonly name: string }>(
    providers: Map<string, T>,
    provider: T
  ): void {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(provider.id) || !provider.name.trim()) {
      throw new Error('Invalid plugin identity.');
    }
    if (providers.has(provider.id)) {
      throw new Error(`Duplicate plugin ID for capability: ${provider.id}.`);
    }
    providers.set(provider.id, provider);
  }
}
