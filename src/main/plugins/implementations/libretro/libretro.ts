import { ImageValidationError, type ImageCache } from '../../../components/images';
import { HttpClient } from '../../../components/http/http-client';
import { RomFormats } from '../../../rom/rom-formats';
import { createDefaultSystemCatalogue, SystemCatalogue } from '../../../systems';
import type { ArtworkType } from '../../../../domain/model/rom-artwork';
import type { CoverChoice, CoverLookup, CoverSearch } from '../../../../contracts/plugins/artwork';
import type { ArtworkProvider } from '../../capabilities';
import { LibretroCatalogue, type LibretroArtworkDirectory } from './libretro-catalogue';
import { LibretroTitleMatcher } from './libretro-title-matcher';
import { libretroConfiguration, isLibretroPlatform } from './libretro-configuration';

const MAX_SEARCH_RESULTS = 8;
const ARTWORK_DIRECTORIES: Readonly<Partial<Record<ArtworkType, LibretroArtworkDirectory>>> = {
  boxart: 'Named_Boxarts',
  screenshot: 'Named_Snaps',
  title_screen: 'Named_Titles'
};

export class Libretro implements ArtworkProvider {

  public readonly description = 'Artwork from the Libretro thumbnail catalogue.';
  public readonly id = libretroConfiguration.id;
  public readonly name = libretroConfiguration.name;
  public readonly artworkTypes: readonly ArtworkType[] = Object.freeze(
    Object.keys(ARTWORK_DIRECTORIES) as ArtworkType[]
  );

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

  // Data loading

  private async loadCoverChoice(
    platform: string,
    filename: string,
    directory: LibretroArtworkDirectory
  ): Promise<CoverChoice | null> {
    const bytes = await this.catalogue.download(
      platform,
      filename,
      this.artwork.maxImageBytes,
      'preview',
      undefined,
      directory
    );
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

  // Public methods

  public async getCover(query: CoverLookup, signal?: AbortSignal): Promise<string | null> {
    const directory = this.artworkDirectory(query.type);
    const platform = this.resolvePlatform(query.system);
    const filename = this.matcher.filename(query);
    if (!filename) {
      return null;
    }
    const bytes = await this.catalogue.download(
      platform,
      filename,
      this.artwork.maxImageBytes,
      'exact',
      signal,
      directory
    );
    return bytes === null ? null : this.artwork.store(bytes);
  }

  public async search(query: CoverSearch): Promise<CoverChoice[]> {
    const directory = this.artworkDirectory(query.type);
    const platform = this.resolvePlatform(query.system);
    if (!query.query.trim() || query.query.length > 120) {
      throw new Error('Enter a game title to search for artwork.');
    }
    const files = await this.catalogue.filenames(platform, directory);
    const matches = this.matcher.match(files, query.query, query.region);
    const results: CoverChoice[] = [];
    for (const filename of matches) {
      const choice = await this.loadCoverChoice(platform, filename, directory);
      if (choice) {
        results.push(choice);
      }
      if (results.length >= MAX_SEARCH_RESULTS) {
        break;
      }
    }
    return results;
  }

  // Private methods

  private artworkDirectory(type: ArtworkType = 'boxart'): LibretroArtworkDirectory {
    const directory = Object.hasOwn(ARTWORK_DIRECTORIES, type) ? ARTWORK_DIRECTORIES[type] : undefined;
    if (!directory) {
      throw new Error(`Unsupported Libretro artwork type: ${type}.`);
    }
    return directory;
  }

  private findByPlatformName(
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

  private resolvePlatform(system: string): string {
    const catalogue = this.systems();
    const mappings = this.mappings();
    const resolved = catalogue.lookup(system);
    let platform: string | undefined;
    if (resolved) {
      platform = Object.hasOwn(mappings, resolved.id) ? mappings[resolved.id] : undefined;
    } else {
      platform = this.findByPlatformName(system, catalogue, mappings);
    }
    if (!isLibretroPlatform(platform)) {
      throw new Error(
        `No Libretro artwork catalogue for system: ${system || '(unassigned)'}. Assign a supported system to the ROM first.`
      );
    }
    return platform;
  }

}
