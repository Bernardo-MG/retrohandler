import type { LibretroClient } from './libretro-client';
import { isSafeUrlPathSegment } from '../../../components/http/url-path-segment';

const MAX_INDEX_ITEMS = 80000;
const INDEX_TTL_MS = 60 * 60 * 1000;
const INDEX_PATHS = ['.index', ''] as const;

type CachedIndex = { expires: number; files: readonly string[] };

/** Each provider owns its catalogue cache; injected clients never share global state. */
export class LibretroCatalogue {
  private readonly cache = new Map<string, CachedIndex>();

  constructor(
    private readonly client: LibretroClient,
    private readonly now = Date.now
  ) {}

  public async getBoxartNames(platform: string): Promise<readonly string[]> {
    const cached = this.cache.get(platform);
    if (cached && cached.expires > this.now()) {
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
        const files = LibretroCatalogue.parseBoxartIndex(await this.client.readIndex(platform, relative));
        if (files.length) {
          return files;
        }
        throw new Error('empty catalogue');
      } catch (error) {
        errors.push(`${relative || 'directory listing'}: ${String(error)}`);
      }
    }
    try {
      const files = LibretroCatalogue.collectBoxartNames(await this.client.readGithubFiles(platform));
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

  /** Collect bounded, unique filenames from the raw or URI-encoded catalogue. */
  public static collectBoxartNames(values: Iterable<string>, encoded = false): string[] {
    const names = new Set<string>();
    for (let value of values) {
      if (encoded) {
        try {
          value = decodeURIComponent(value);
        } catch {
          continue;
        }
      }
      if (value.toLowerCase().endsWith('.png') && value.length <= 220 && isSafeUrlPathSegment(value)) {
        names.add(value);
        if (names.size === MAX_INDEX_ITEMS) {
          break;
        }
      }
    }
    return [...names];
  }

  public static parseBoxartIndex(data: string): string[] {
    return LibretroCatalogue.collectBoxartNames(LibretroCatalogue.indexNames(data), true);
  }

  private static *indexNames(data: string): Generator<string> {
    if (/<(?:html|a)\b/i.test(data)) {
      for (const match of data.matchAll(/href\s*=\s*["']([^"']+\.png)["']/gi)) {
        yield match[1].replace(/&amp;/g, '&');
      }
    } else {
      for (const line of data.split(/\r?\n/)) {
        yield line.trim();
      }
    }
  }
}
