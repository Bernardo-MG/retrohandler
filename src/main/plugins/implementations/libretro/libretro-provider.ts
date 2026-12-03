import { ImageValidationError, type ImageCache } from '../../../components/images';
import { ResponseBodyError } from '../../../components/http/response-body-error';
import type { CoverChoice, CoverLookup, CoverSearch } from '../../../../contracts/plugins/artwork';
import type { ArtworkProvider } from '../../capabilities/artwork-provider';
import { LibretroCatalogue } from './libretro-catalogue';
import { LibretroClient } from './libretro-client';
import { LibretroPlatformResolver } from './libretro-platform-resolver';
import { LibretroTitleMatcher } from './libretro-title-matcher';
import { libretroIdentity } from './libretro-configuration';

const MAX_PREVIEWS = 8;

export class LibretroProvider implements ArtworkProvider {
  public readonly id = libretroIdentity.id;
  public readonly name = libretroIdentity.name;

  private readonly catalogue: LibretroCatalogue;
  private readonly matcher = new LibretroTitleMatcher();

  constructor(
    private readonly artwork: Pick<ImageCache, 'store' | 'maxImageBytes'>,
    private readonly client = new LibretroClient(),
    private readonly resolvePlatform: (system: string) => string | null = LibretroPlatformResolver.resolve
  ) {
    this.catalogue = new LibretroCatalogue(client);
  }

  public async findCover(query: CoverLookup): Promise<string | null> {
    const platform = this.resolvePlatform(query.system);
    if (!platform) {
      throw new Error(
        `No Libretro artwork catalogue for system: ${query.system || '(unassigned)'}. Assign a supported system to the ROM first.`
      );
    }
    for (const title of this.matcher.candidates(query.names)) {
      const response = await this.requestImage(platform, `${title}.png`, 'artwork');
      if (response === null) {
        continue;
      }
      const bytes = await this.readExactImage(response);
      return this.artwork.store(bytes);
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
    const files = await this.catalogue.getBoxartNames(platform);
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

  private async requestImage(
    platform: string,
    filename: string,
    label: 'artwork' | 'image'
  ): Promise<Response | null> {
    const response = await this.client.requestBoxart(platform, filename);
    if (response.status === 404) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`Libretro ${label} HTTP ${response.status}.`);
    }
    return response;
  }

  private async readExactImage(response: Response): Promise<Buffer> {
    try {
      return await this.client.readBoxartBytes(response, this.artwork.maxImageBytes);
    } catch (error) {
      if (!(error instanceof ResponseBodyError)) {
        throw error;
      }
      if (error.reason === 'missing') {
        throw new Error('Libretro artwork has no image data.');
      }
      throw new Error('Libretro artwork exceeds size limit.');
    }
  }

  private async previewCover(platform: string, filename: string): Promise<CoverChoice | null> {
    const response = await this.requestImage(platform, filename, 'image');
    if (response === null) {
      return null;
    }
    let bytes: Buffer;
    try {
      bytes = await this.client.readBoxartBytes(response, this.artwork.maxImageBytes);
    } catch (error) {
      if (error instanceof ResponseBodyError) {
        return null;
      }
      throw error;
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
