import { ImageValidationError, type ImageCache } from '../../../components/images';
import { HttpClient } from '../../../components/http/http-client';
import { RomFormats } from '../../../rom/rom-formats';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../../systems';
import type { CoverChoice, CoverLookup, CoverSearch } from '../../../../contracts/plugins/artwork';
import type { ArtworkProvider } from '../../capabilities/artwork-provider';
import { LibretroCatalogue } from './libretro-catalogue';
import { LibretroTitleMatcher } from './libretro-title-matcher';
import { libretroConfiguration, isLibretroPlatform } from './libretro-configuration';

const MAX_PREVIEWS = 8;

export class Libretro implements ArtworkProvider {
  public readonly id = libretroConfiguration.id;
  public readonly name = libretroConfiguration.name;

  private readonly catalogue: LibretroCatalogue;
  private readonly matcher: LibretroTitleMatcher;

  constructor(
    private readonly artwork: ImageCache,
    http = new HttpClient(),
    private readonly systems: () => SystemCatalogue = createDefaultSystemCatalogue,
    private readonly mappings: () => Readonly<Partial<Record<string, string>>> = () =>
      libretroConfiguration.defaults
  ) {
    this.catalogue = new LibretroCatalogue(http);
    this.matcher = new LibretroTitleMatcher(new RomFormats(systems));
  }

  public async findCover(query: CoverLookup): Promise<string | null> {
    const platform = this.requirePlatform(query.system);
    for (const title of this.matcher.candidates(query.names)) {
      const bytes = await this.catalogue.download(platform, `${title}.png`, this.artwork.maxImageBytes);
      if (bytes !== null) {
        return this.artwork.store(bytes);
      }
    }
    return null;
  }

  public async searchCovers(query: CoverSearch): Promise<CoverChoice[]> {
    const platform = this.requirePlatform(query.system);
    if (!query.query.trim() || query.query.length > 120) {
      throw new Error('Enter a game title to search for box art.');
    }
    const files = await this.catalogue.filenames(platform);
    const matches = this.matcher.match(files, query.query, query.region);
    const results: CoverChoice[] = [];
    for (const filename of matches) {
      const choice = await this.previewCover(platform, filename);
      if (choice) {
        results.push(choice);
      }
      if (results.length >= MAX_PREVIEWS) {
        break;
      }
    }
    return results;
  }

  public static resolvePlatform(
    system: string,
    catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, string>>> = libretroConfiguration.defaults
  ): string | null {
    const resolved = catalogue.lookup(system);
    if (resolved) {
      const platform = Object.hasOwn(mappings, resolved.id) ? mappings[resolved.id] : undefined;
      return isLibretroPlatform(platform) ? platform : null;
    }

    const platform = Libretro.findByPlatformName(system, catalogue, mappings);
    return isLibretroPlatform(platform) ? platform : null;
  }

  private static findByPlatformName(
    system: string,
    catalogue: SystemCatalogue,
    mappings: Readonly<Partial<Record<string, string>>>
  ): string | undefined {
    const key = SystemCatalogue.normalizeName(system);
    let match: string | undefined;
    for (const { id } of catalogue.list()) {
      const name = Object.hasOwn(mappings, id) ? mappings[id] : undefined;
      if (typeof name === 'string' && SystemCatalogue.normalizeName(name) === key) {
        if (match !== undefined) {
          return undefined;
        }
        match = name;
      }
    }
    return match;
  }

  private requirePlatform(system: string): string {
    const platform = Libretro.resolvePlatform(system, this.systems(), this.mappings());
    if (!platform) {
      throw new Error(
        `No Libretro artwork catalogue for system: ${system || '(unassigned)'}. Assign a supported system to the ROM first.`
      );
    }
    return platform;
  }

  private async previewCover(platform: string, filename: string): Promise<CoverChoice | null> {
    const bytes = await this.catalogue.download(platform, filename, this.artwork.maxImageBytes, 'preview');
    if (bytes === null) {
      return null;
    }
    try {
      const artworkId = await this.artwork.store(bytes);
      return { title: filename.slice(0, -4), artworkId };
    } catch (error) {
      // A broken image may be skipped, but storage failures must remain visible.
      if (error instanceof ImageValidationError) {
        return null;
      }
      throw error;
    }
  }
}
