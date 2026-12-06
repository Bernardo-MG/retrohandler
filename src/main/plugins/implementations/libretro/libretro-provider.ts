import { ImageValidationError, type ImageCache } from '../../../components/images';
import type { CoverChoice, CoverLookup, CoverSearch } from '../../../../contracts/plugins/artwork';
import type { ArtworkProvider } from '../../capabilities/artwork-provider';
import { LibretroCatalogue } from './libretro-catalogue';
import { LibretroPlatformResolver } from './libretro-platform-resolver';
import { LibretroTitleMatcher } from './libretro-title-matcher';
import { libretroIdentity } from './libretro-identity';

const MAX_PREVIEWS = 8;

export class LibretroProvider implements ArtworkProvider {
  public readonly id = libretroIdentity.id;
  public readonly name = libretroIdentity.name;

  private readonly matcher = new LibretroTitleMatcher();

  constructor(
    private readonly artwork: Pick<ImageCache, 'store' | 'maxImageBytes'>,
    private readonly catalogue = new LibretroCatalogue(),
    private readonly resolvePlatform: (system: string) => string | null = LibretroPlatformResolver.resolve
  ) {}

  public async findCover(query: CoverLookup): Promise<string | null> {
    const platform = this.resolvePlatform(query.system);
    if (!platform) {
      throw new Error(
        `No Libretro artwork catalogue for system: ${query.system || '(unassigned)'}. Assign a supported system to the ROM first.`
      );
    }
    for (const title of this.matcher.candidates(query.names)) {
      const bytes = await this.catalogue.download(platform, `${title}.png`, this.artwork.maxImageBytes);
      if (bytes !== null) {
        return this.artwork.store(bytes);
      }
    }
    return null;
  }

  public async searchCovers(query: CoverSearch): Promise<CoverChoice[]> {
    const platform = this.resolvePlatform(query.system);
    if (!platform) {
      throw new Error(`No Libretro artwork catalogue for system: ${query.system || '(unassigned)'}.`);
    }
    if (!query.query.trim() || query.query.length > 120) {
      throw new Error('Enter a game title to search for box art.');
    }
    const files = await this.catalogue.filenames(platform);
    const matches = this.matcher.match(files, { title: query.query, region: query.region });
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
