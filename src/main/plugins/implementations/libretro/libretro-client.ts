import { HttpClient } from '../../../components/http/http-client';
import { ResponseBodyError } from '../../../components/http/response-body-error';
import { parseGithubTree, type GithubEntry } from '../../../components/http/github-tree';

const THUMBNAIL_HOST = 'https://thumbnails.libretro.com';
const GITHUB_API = 'https://api.github.com/repos/libretro-thumbnails';
const GITHUB_RAW = 'https://raw.githubusercontent.com/libretro-thumbnails';
const MAX_INDEX_BYTES = 4 * 1024 * 1024;
const MAX_GITHUB_TREE_BYTES = 32 * 1024 * 1024;
const BOXART_TIMEOUT_MS = 12000;
const INDEX_TIMEOUT_MS = 15000;

/** Owns official URLs, timeouts, fallback and response status handling. */
export class LibretroClient {
  constructor(private readonly http = new HttpClient()) {}

  public async requestBoxart(platform: string, filename: string): Promise<Response> {
    const suffix = `Named_Boxarts/${encodeURIComponent(filename)}`;
    const primary = `${THUMBNAIL_HOST}/${encodeURIComponent(platform)}/${suffix}`;
    try {
      const response = await this.requestImage(primary);
      if (response.ok) {
        return response;
      }
      await response.body?.cancel();
    } catch {
      /* Try the official GitHub mirror. */
    }
    const mirror = `${GITHUB_RAW}/${this.githubRepo(platform)}/master/${suffix}`;
    return this.requestImage(mirror);
  }

  public async readIndex(platform: string, relative: '.index' | ''): Promise<string> {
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

  public async readGithubFiles(platform: string): Promise<string[]> {
    const root = await this.loadGithubTree(platform, 'master');
    const boxarts = root.find((entry) => entry.path === 'Named_Boxarts' && entry.type === 'tree');
    if (!boxarts || typeof boxarts.sha !== 'string' || !/^[a-f0-9]{40}$/i.test(boxarts.sha)) {
      throw new Error('GitHub Named_Boxarts tree not found.');
    }
    const entries = await this.loadGithubTree(platform, boxarts.sha);
    return entries.filter((entry) => entry.type === 'blob').map((entry) => entry.path);
  }

  public readBoxartBytes(response: Response, maxBytes: number): Promise<Buffer> {
    return this.http.readBytes(response, maxBytes);
  }

  private requestImage(url: string): Promise<Response> {
    return this.http.get(url, { redirect: 'error', signal: AbortSignal.timeout(BOXART_TIMEOUT_MS) });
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
