import { throwIfCancelled } from '../../../utils/cancellation';
import { HttpClient } from '../../../components/http/http-client';
import { ResponseBodyError } from '../../../components/http/response-body-error';
import { parseGithubTree, type GithubEntry } from '../../../components/http/github-tree';
import { isSafeUrlPathSegment } from '../../../components/http/url-path-segment';

const THUMBNAIL_HOST = 'https://thumbnails.libretro.com';
const GITHUB_API = 'https://api.github.com/repos/libretro-thumbnails';
const GITHUB_RAW = 'https://raw.githubusercontent.com/libretro-thumbnails';
const MAX_INDEX_BYTES = 4 * 1024 * 1024;
const MAX_GITHUB_TREE_BYTES = 32 * 1024 * 1024;
const BOXART_TIMEOUT_MS = 12000;
const INDEX_TIMEOUT_MS = 15000;
const MAX_INDEX_ITEMS = 80000;
const MAX_CACHED_PLATFORMS = 8;
const MAX_PENDING_INDEXES = 4;
const INDEX_TTL_MS = 60 * 60 * 1000;
const INDEX_PATHS = ['.index', ''] as const;

type CachedIndex = { expires: number; files: readonly string[] };

/** Remote artwork access and per-instance catalogue cache. */
export class LibretroCatalogue {
  private readonly cache = new Map<string, CachedIndex>();
  private readonly pending = new Map<string, Promise<readonly string[]>>();

  constructor(
    private readonly http = new HttpClient(),
    private readonly now = Date.now
  ) {}

  public async filenames(platform: string): Promise<readonly string[]> {
    const now = this.now();
    for (const [key, entry] of this.cache) {
      if (entry.expires <= now) {
        this.cache.delete(key);
      }
    }
    const cached = this.cache.get(platform);
    if (cached) {
      this.cache.delete(platform);
      this.cache.set(platform, cached);
      return cached.files;
    }
    const pending = this.pending.get(platform);
    if (pending) {
      return pending;
    }
    if (this.pending.size >= MAX_PENDING_INDEXES) {
      throw new Error('Too many Libretro catalogue requests are running.');
    }
    const request = this.loadBoxartNames(platform).then((names) => {
      const files = Object.freeze(names);
      if (this.cache.size >= MAX_CACHED_PLATFORMS) {
        const oldest = this.cache.keys().next();
        if (!oldest.done) {
          this.cache.delete(oldest.value);
        }
      }
      this.cache.set(platform, { expires: this.now() + INDEX_TTL_MS, files });
      return files;
    });
    this.pending.set(platform, request);
    try {
      return await request;
    } finally {
      this.pending.delete(platform);
    }
  }

  /** A missing image is not an error. Preview searches also skip invalid response bodies. */
  public async download(
    platform: string,
    filename: string,
    maxBytes: number,
    mode: 'exact' | 'preview' = 'exact',
    signal?: AbortSignal
  ): Promise<Buffer | null> {
    const response = await this.requestBoxart(platform, filename, signal);
    if (signal?.aborted) {
      await response.body?.cancel().catch(() => undefined);
      throwIfCancelled(signal);
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 404) {
        return null;
      }
      const label = mode === 'exact' ? 'artwork' : 'image';
      throw new Error(`Libretro ${label} HTTP ${response.status}.`);
    }
    try {
      const bytes = await this.http.readBytes(response, maxBytes);
      throwIfCancelled(signal);
      return bytes;
    } catch (error) {
      if (!(error instanceof ResponseBodyError)) {
        throw error;
      }
      if (mode === 'preview') {
        return null;
      }
      throw new Error(
        error.reason === 'missing'
          ? 'Libretro artwork has no image data.'
          : 'Libretro artwork exceeds size limit.'
      );
    }
  }

  private async loadBoxartNames(platform: string): Promise<string[]> {
    const errors: string[] = [];
    for (const relative of INDEX_PATHS) {
      try {
        const files = this.parseBoxartIndex(await this.readIndex(platform, relative));
        if (files.length) {
          return files;
        }
        errors.push(`${relative || 'directory listing'}: Error: empty catalogue`);
      } catch (error) {
        errors.push(`${relative || 'directory listing'}: ${String(error)}`);
      }
    }
    try {
      const files = this.collectBoxartNames(await this.readGithubFiles(platform));
      if (files.length) {
        return files;
      }
      errors.push('GitHub: empty catalogue');
    } catch (error) {
      errors.push(`GitHub: ${String(error)}`);
    }
    throw new Error(`Libretro artwork catalogue unavailable for ${platform} (${errors.join('; ')}).`);
  }

  /** Collect bounded, unique raw filenames. */
  private collectBoxartNames(values: Iterable<string>): string[] {
    const names = new Set<string>();
    for (const value of values) {
      if (value.toLowerCase().endsWith('.png') && value.length <= 220 && isSafeUrlPathSegment(value)) {
        names.add(value);
        if (names.size === MAX_INDEX_ITEMS) {
          break;
        }
      }
    }
    return [...names];
  }

  private parseBoxartIndex(data: string): string[] {
    return this.collectBoxartNames(this.indexNames(data));
  }

  private *indexNames(data: string): Generator<string> {
    const values = /<(?:html|a)\b/i.test(data)
      ? data.matchAll(/href\s*=\s*["']([^"']+\.png)["']/gi)
      : data.split(/\r?\n/);
    for (const value of values) {
      const name = typeof value === 'string' ? value.trim() : value[1].replace(/&amp;/g, '&');
      try {
        yield decodeURIComponent(name);
      } catch {
        // Ignore malformed URI-encoded filenames.
      }
    }
  }

  private async requestBoxart(platform: string, filename: string, signal?: AbortSignal): Promise<Response> {
    throwIfCancelled(signal);
    const suffix = `Named_Boxarts/${encodeURIComponent(filename)}`;
    const primary = `${THUMBNAIL_HOST}/${encodeURIComponent(platform)}/${suffix}`;
    let primaryFailure: string | undefined;
    try {
      const response = await this.requestImage(primary, signal);
      if (response.ok) {
        return response;
      }
      if (response.status !== 404) {
        primaryFailure = `HTTP ${response.status}`;
      }
      await response.body?.cancel().catch(() => undefined);
    } catch (error) {
      primaryFailure = String(error);
    }
    throwIfCancelled(signal);
    const mirror = `${GITHUB_RAW}/${this.githubRepo(platform)}/master/${suffix}`;
    const response = await this.requestImage(mirror, signal);
    if (response.status === 404 && primaryFailure !== undefined) {
      await response.body?.cancel().catch(() => undefined);
      throwIfCancelled(signal);
      throw new Error(
        `Libretro primary artwork source failed (${primaryFailure}); mirror returned HTTP 404.`
      );
    }
    return response;
  }

  private async readIndex(platform: string, relative: '.index' | ''): Promise<string> {
    const url = `${THUMBNAIL_HOST}/${encodeURIComponent(platform)}/Named_Boxarts/${relative}`;
    const response = await this.http.get(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(INDEX_TIMEOUT_MS)
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status}`);
    }
    return this.readIndexText(response, MAX_INDEX_BYTES);
  }

  private async readGithubFiles(platform: string): Promise<string[]> {
    const root = await this.loadGithubTree(platform, 'master');
    const boxarts = root.find((entry) => entry.path === 'Named_Boxarts' && entry.type === 'tree');
    if (!boxarts || typeof boxarts.sha !== 'string' || !/^[a-f0-9]{40}$/i.test(boxarts.sha)) {
      throw new Error('GitHub Named_Boxarts tree not found.');
    }
    const entries = await this.loadGithubTree(platform, boxarts.sha);
    return entries.filter((entry) => entry.type === 'blob').map((entry) => entry.path);
  }

  private requestImage(url: string, signal?: AbortSignal): Promise<Response> {
    const timeout = AbortSignal.timeout(BOXART_TIMEOUT_MS);
    return this.http.get(url, {
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
  }

  private githubRepo(platform: string): string {
    return encodeURIComponent(platform.replace(/ /g, '_'));
  }

  private async loadGithubTree(platform: string, ref: string): Promise<GithubEntry[]> {
    const url = `${GITHUB_API}/${this.githubRepo(platform)}/git/trees/${encodeURIComponent(ref)}`;
    const response = await this.http.get(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(INDEX_TIMEOUT_MS),
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Retrohandler' }
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`GitHub tree HTTP ${response.status}.`);
    }
    return parseGithubTree(await this.readIndexText(response, MAX_GITHUB_TREE_BYTES));
  }

  private async readIndexText(response: Response, maxBytes: number): Promise<string> {
    try {
      return await this.http.readText(response, maxBytes);
    } catch (error) {
      if (!(error instanceof ResponseBodyError)) {
        throw error;
      }
      if (error.reason === 'missing') {
        throw new Error('Libretro artwork index is empty.');
      }
      throw new Error(`Libretro artwork index exceeds ${maxBytes / (1024 * 1024)} MiB.`);
    }
  }
}
