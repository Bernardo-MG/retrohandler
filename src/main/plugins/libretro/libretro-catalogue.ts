import type { LibretroClient } from './libretro-client';
import { LibretroIndexParser } from './libretro-index-parser';

const INDEX_TTL_MS = 60 * 60 * 1000;
const INDEX_PATHS = ['.index', ''] as const;

type CachedIndex = { expires: number; files: readonly string[] };

/** Each provider owns its catalogue cache; injected clients never share global state. */
export class LibretroCatalogue {
  private readonly parser = new LibretroIndexParser();
  private readonly cache = new Map<string, CachedIndex>();

  constructor(
    private readonly client: LibretroClient,
    private readonly now = Date.now
  ) {}

  public async getBoxartNames(platform: string, refresh = false): Promise<readonly string[]> {
    const cached = this.cache.get(platform);
    if (!refresh && cached && cached.expires > this.now()) {
      return cached.files;
    }
    const files = Object.freeze(await this.loadBoxartNames(platform));
    this.cache.set(platform, { expires: this.now() + INDEX_TTL_MS, files });
    return files;
  }

  private async loadBoxartNames(platform: string): Promise<string[]> {
    const errors: string[] = [];
    for (const relative of INDEX_PATHS) {
      try {
        const files = this.parser.parse(await this.client.readIndex(platform, relative));
        if (files.length) {
          return files;
        }
        throw new Error('empty catalogue');
      } catch (error) {
        errors.push(`${relative || 'directory listing'}: ${String(error)}`);
      }
    }
    try {
      const files = this.parser.collectBoxartNames(await this.client.readGithubFiles(platform));
      if (files.length) {
        return files;
      }
    } catch (error) {
      errors.push(`GitHub: ${String(error)}`);
    }
    throw new Error(
      `Libretro artwork catalogue unavailable for ${platform} (${errors.join('; ') || 'empty catalogue'}).`
    );
  }
}
