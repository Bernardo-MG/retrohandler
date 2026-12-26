import { throwIfCancelled } from '../../../components/cancellation';
import { HttpClient } from '../../../components/http/http-client';
import { ResponseBodyError } from '../../../components/http/response-body-error';
import { parseGithubTree, type GithubEntry } from '../../../components/http/github-tree';
import { isSafeUrlPathSegment } from '../../../components/http/url-path-segment';

const THUMBNAIL_HOST = 'https://thumbnails.libretro.com';
const GITHUB_API = 'https://api.github.com/repos/libretro-thumbnails';
const GITHUB_RAW = 'https://raw.githubusercontent.com/libretro-thumbnails';
const MAX_INDEX_BYTES = 4 * 1024 * 1024;
const MAX_GITHUB_TREE_BYTES = 32 * 1024 * 1024;
const ARTWORK_TIMEOUT_MS = 12000;
const INDEX_TIMEOUT_MS = 15000;
const MAX_INDEX_ITEMS = 80000;
const MAX_CACHED_INDEXES = 8;
const MAX_PENDING_INDEXES = 4;
const INDEX_TTL_MS = 60 * 60 * 1000;

export type LibretroArtworkDirectory = 'Named_Boxarts' | 'Named_Snaps' | 'Named_Titles';

type CachedIndex = { expires: number; files: readonly string[] };

/** Remote artwork access and per-instance catalogue cache. */
export class LibretroCatalogue {

  private readonly cache = new Map<string, CachedIndex>();
  private readonly pending = new Map<string, Promise<readonly string[]>>();

  constructor(
    private readonly http = new HttpClient(),
    private readonly now = Date.now
  ) {}

  // Data loading

  private async loadArtworkNames(platform: string, directory: LibretroArtworkDirectory): Promise<string[]> {
    const sources = [
      { name: '.index', read: () => this.readThumbnailIndex(platform, directory, '.index') },
      { name: 'directory listing', read: () => this.readThumbnailIndex(platform, directory, '') },
      { name: 'GitHub', read: () => this.readGithubArtworkNames(platform, directory) }
    ];
    const errors: string[] = [];
    for (const { name, read } of sources) {
      try {
        const files = await read();
        if (files.length) {
          return files;
        }
        errors.push(`${name}: empty catalogue`);
      } catch (error) {
        errors.push(`${name}: ${String(error)}`);
      }
    }
    throw new Error(`Libretro artwork catalogue unavailable for ${platform} (${errors.join('; ')}).`);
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

  // Public methods

  /** Try the same filename on each source. Preview searches tolerate invalid response bodies. */
  public async download(
    platform: string,
    filename: string,
    maxBytes: number,
    mode: 'exact' | 'preview' = 'exact',
    signal?: AbortSignal,
    directory: LibretroArtworkDirectory = 'Named_Boxarts'
  ): Promise<Buffer | null> {
    const suffix = `${directory}/${encodeURIComponent(filename)}`;
    const sources = [
      { name: 'primary', url: `${THUMBNAIL_HOST}/${encodeURIComponent(platform)}/${suffix}` },
      { name: 'mirror', url: `${GITHUB_RAW}/${this.githubRepo(platform)}/master/${suffix}` }
    ];
    const outcomes: string[] = [];
    let failed = false;
    for (const { name, url } of sources) {
      throwIfCancelled(signal);
      try {
        const bytes = await this.readImage(url, maxBytes, signal);
        throwIfCancelled(signal);
        if (bytes !== null) {
          return bytes;
        }
        outcomes.push(`${name}: HTTP 404`);
      } catch (error) {
        throwIfCancelled(signal);
        if (error instanceof ResponseBodyError) {
          const reason = error.reason === 'missing' ? 'no image data' : 'exceeds size limit';
          outcomes.push(`${name}: ${reason}`);
          failed ||= mode === 'exact';
        } else {
          outcomes.push(`${name}: ${String(error)}`);
          failed = true;
        }
      }
    }
    if (failed) {
      throw new Error(`Libretro artwork sources failed (${outcomes.join('; ')}).`);
    }
    return null;
  }

  public async filenames(
    platform: string,
    directory: LibretroArtworkDirectory = 'Named_Boxarts'
  ): Promise<readonly string[]> {
    const cacheKey = JSON.stringify([platform, directory]);
    const now = this.now();
    for (const [key, entry] of this.cache) {
      if (entry.expires <= now) {
        this.cache.delete(key);
      }
    }
    const cached = this.cache.get(cacheKey);
    if (cached) {
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      return cached.files;
    }
    const pending = this.pending.get(cacheKey);
    if (pending) {
      return pending;
    }
    if (this.pending.size >= MAX_PENDING_INDEXES) {
      throw new Error('Too many Libretro catalogue requests are running.');
    }
    const request = this.loadArtworkNames(platform, directory).then((names) => {
      const files = Object.freeze(names);
      if (this.cache.size >= MAX_CACHED_INDEXES) {
        const oldest = this.cache.keys().next();
        if (!oldest.done) {
          this.cache.delete(oldest.value);
        }
      }
      this.cache.set(cacheKey, { expires: this.now() + INDEX_TTL_MS, files });
      return files;
    });
    this.pending.set(cacheKey, request);
    try {
      return await request;
    } finally {
      this.pending.delete(cacheKey);
    }
  }

  // Private methods

  private githubRepo(platform: string): string {
    return encodeURIComponent(platform.replace(/ /g, '_'));
  }

  private isArtworkName(value: string): boolean {
    return value.toLowerCase().endsWith('.png') && value.length <= 220 && isSafeUrlPathSegment(value);
  }

  private parseArtworkIndex(data: string): string[] {
    const names = new Set<string>();
    const values = /<(?:html|a)\b/i.test(data)
      ? data.matchAll(/href\s*=\s*["']([^"']+\.png)["']/gi)
      : data.split(/\r?\n/);
    for (const value of values) {
      const name = typeof value === 'string' ? value.trim() : value[1].replace(/&amp;/g, '&');
      try {
        const decoded = decodeURIComponent(name);
        if (this.isArtworkName(decoded)) {
          names.add(decoded);
        }
      } catch {
        // Ignore malformed URI-encoded filenames.
      }
      if (names.size === MAX_INDEX_ITEMS) {
        break;
      }
    }
    return [...names];
  }

  private async readGithubArtworkNames(
    platform: string,
    directory: LibretroArtworkDirectory
  ): Promise<string[]> {
    const root = await this.loadGithubTree(platform, 'master');
    const artwork = root.find((entry) => entry.path === directory && entry.type === 'tree');
    if (!artwork || typeof artwork.sha !== 'string' || !/^[a-f0-9]{40}$/i.test(artwork.sha)) {
      throw new Error(`GitHub ${directory} tree not found.`);
    }
    const entries = await this.loadGithubTree(platform, artwork.sha);
    const names = new Set<string>();
    for (const entry of entries) {
      if (entry.type === 'blob' && this.isArtworkName(entry.path)) {
        names.add(entry.path);
        if (names.size === MAX_INDEX_ITEMS) {
          break;
        }
      }
    }
    return [...names];
  }

  private async readImage(url: string, maxBytes: number, signal?: AbortSignal): Promise<Buffer | null> {
    const timeout = AbortSignal.timeout(ARTWORK_TIMEOUT_MS);
    const response = await this.http.get(url, {
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (signal?.aborted || !response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throwIfCancelled(signal);
      if (response.status === 404) {
        return null;
      }
      throw new Error(`HTTP ${response.status}`);
    }
    const bytes = await this.http.readBytes(response, maxBytes);
    if (bytes.length === 0) {
      throw new ResponseBodyError('missing');
    }
    return bytes;
  }

  private async readIndexText(response: Response, maxBytes: number): Promise<string> {
    try {
      return await this.http.readText(response, maxBytes);
    } catch (error) {
      if (!(error instanceof ResponseBodyError)) {
        throw error;
      }
      if (error.reason === 'missing') {
        throw new Error('Libretro artwork index is empty.', { cause: error });
      }
      throw new Error(`Libretro artwork index exceeds ${maxBytes / (1024 * 1024)} MiB.`, { cause: error });
    }
  }

  private async readThumbnailIndex(
    platform: string,
    directory: LibretroArtworkDirectory,
    relative: '.index' | ''
  ): Promise<string[]> {
    const url = `${THUMBNAIL_HOST}/${encodeURIComponent(platform)}/${directory}/${relative}`;
    const response = await this.http.get(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(INDEX_TIMEOUT_MS)
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status}`);
    }
    return this.parseArtworkIndex(await this.readIndexText(response, MAX_INDEX_BYTES));
  }

}
