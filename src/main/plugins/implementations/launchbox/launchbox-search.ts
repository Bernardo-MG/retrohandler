import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import defaultMappings from './default-mappings.json';

/** Resolves catalogue search criteria using the same normalization as imported records. */
export class LaunchBoxSearch {
  public readonly normalizedTitle: string;
  public readonly normalizedPlatforms: readonly string[];

  constructor(
    query: { title: string; platform: string },
    catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, readonly string[]>>> = defaultMappings
  ) {
    this.normalizedTitle = LaunchBoxSearch.normalizeTitle(query.title);
    const id = catalogue.lookup(query.platform)?.id;
    const configured = id && Object.hasOwn(mappings, id) ? (mappings[id] ?? []) : [];
    this.normalizedPlatforms = Array.from(
      new Set([query.platform, ...configured].map(LaunchBoxSearch.normalizePlatform).filter(Boolean))
    );
  }

  public static normalizeTitle(title: string): string {
    return title.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  public static normalizePlatform(platform: string): string {
    return platform.toLowerCase().replace(/[^a-z0-9]/g, '');
  }
}
