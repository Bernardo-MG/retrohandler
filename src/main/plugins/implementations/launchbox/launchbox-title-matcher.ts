import type { LaunchBoxGame, LaunchBoxMatch } from '../../../contracts/persistence';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import defaultMappings from './default-mappings.json';

export type LaunchBoxCandidate = Pick<LaunchBoxGame, 'id' | 'title' | 'platform' | 'released'>;

/** Offline title and platform ranking, independent of SQL and persistence. */
export class LaunchBoxTitleMatcher {
  public readonly normalizedTitle: string;
  private readonly platforms: ReadonlySet<string>;

  constructor(
    query: { title: string; platform: string },
    catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, readonly string[]>>> = defaultMappings
  ) {
    this.normalizedTitle = LaunchBoxTitleMatcher.normalizeTitle(query.title);
    const id = catalogue.lookup(query.platform)?.id;
    const configured = id && Object.hasOwn(mappings, id) ? (mappings[id] ?? []) : [];
    this.platforms = new Set(
      [query.platform, ...configured].map((platform) => this.normalizePlatform(platform)).filter(Boolean)
    );
  }

  public static normalizeTitle(title: string): string {
    return title.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  public rank(candidates: readonly LaunchBoxCandidate[]): LaunchBoxMatch[] {
    return candidates
      .map((game) => ({ game, score: this.score(game.title, game.platform) }))
      .sort(
        (first, second) =>
          second.score - first.score ||
          first.game.title.localeCompare(second.game.title) ||
          first.game.id - second.game.id
      )
      .slice(0, 20)
      .map(({ game }) => ({
        id: game.id,
        title: game.title,
        released: game.released,
        slug: null,
        platform: game.platform
      }));
  }

  private score(title: string, platform: string): number {
    const titleScore = LaunchBoxTitleMatcher.normalizeTitle(title) === this.normalizedTitle ? 4 : 0;
    return titleScore + (this.platforms.has(this.normalizePlatform(platform)) ? 2 : 0);
  }

  private normalizePlatform(platform: string): string {
    return platform.toLowerCase().replace(/[^a-z0-9]/g, '');
  }
}
