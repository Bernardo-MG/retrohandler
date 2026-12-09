import type { LaunchBoxGame } from './launchbox-game';
import type { LaunchBoxMatch, LaunchBoxRepository } from './launchbox-repository';
import { LaunchBoxSearch } from './launchbox-search';
import type { LaunchBoxStorage } from './launchbox-storage';
import type { SystemCatalogue } from '../../../systems';

type MappingSource = () => Readonly<Record<string, readonly string[]>>;

/** Reads only the published LaunchBox catalogue. */
export class SqliteLaunchBoxRepository implements LaunchBoxRepository {
  constructor(
    private readonly storage: LaunchBoxStorage,
    private readonly catalogue: () => SystemCatalogue,
    private readonly mappings?: MappingSource
  ) {}

  public search(term: string, platform: string): LaunchBoxMatch[] {
    const search = new LaunchBoxSearch({ title: term, platform }, this.catalogue(), this.mappings?.());
    const normalized = search.normalizedTitle;
    if (!normalized || normalized.length > 160) {
      throw new Error('Invalid LaunchBox search.');
    }
    const escaped = normalized.replace(/[!%_]/g, (c) => `!${c}`);
    return this.storage.read((executor) =>
      executor.findAll<LaunchBoxMatch>(
        'launchbox.search',
        `${escaped}%`,
        normalized,
        JSON.stringify(search.normalizedPlatforms)
      )
    );
  }

  public getGame(id: number): LaunchBoxGame | null {
    return this.storage.read((executor) => executor.findOne<LaunchBoxGame>('launchbox.getGame', id));
  }
}
