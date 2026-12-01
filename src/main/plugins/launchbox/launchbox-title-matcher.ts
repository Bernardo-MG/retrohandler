import type { LaunchBoxGame, LaunchBoxMatch } from '../../contracts/persistence';
import { currentSystemCatalogue, type SystemCatalogue } from '../../systems';
import defaultMappings from './default-mappings.json';

export type LaunchBoxCandidate = Pick<LaunchBoxGame, 'id' | 'title' | 'platform' | 'released'>;

export function normalizeLaunchBoxName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Offline title and platform ranking, independent of SQL and persistence. */
export class LaunchBoxTitleMatcher {
  public readonly normalizedTitle: string;
  private readonly platforms: ReadonlySet<string>;

  constructor(
    query: { title: string; platform: string },
    catalogue: SystemCatalogue = currentSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, readonly string[]>>> = defaultMappings
  ) {
    this.normalizedTitle = normalizeLaunchBoxName(query.title);
    const system = catalogue.lookup(query.platform);
    const configured = system && Object.hasOwn(mappings, system.id) ? mappings[system.id] : undefined;
    this.platforms = new Set(
      [query.platform, ...(configured ?? [])]
        .map((platform) => this.normalizePlatform(platform))
        .filter(Boolean)
    );
  }

  public rank(candidates: readonly LaunchBoxCandidate[]): LaunchBoxMatch[] {
    return [...candidates]
      .sort((first, second) => this.compare(first, second))
      .slice(0, 20)
      .map((game) => this.toLaunchBoxMatch(game));
  }

  private compare(first: LaunchBoxCandidate, second: LaunchBoxCandidate): number {
    return (
      this.score(second) - this.score(first) ||
      first.title.localeCompare(second.title) ||
      first.id - second.id
    );
  }

  private score(candidate: LaunchBoxCandidate): number {
    const titleScore = normalizeLaunchBoxName(candidate.title) === this.normalizedTitle ? 4 : 0;
    return titleScore + (this.matchesPlatform(candidate.platform) ? 2 : 0);
  }

  private matchesPlatform(platform: string): boolean {
    return this.platforms.has(this.normalizePlatform(platform));
  }

  private normalizePlatform(platform: string): string {
    return platform.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private toLaunchBoxMatch(game: LaunchBoxCandidate): LaunchBoxMatch {
    return { id: game.id, title: game.title, released: game.released, slug: null, platform: game.platform };
  }
}
