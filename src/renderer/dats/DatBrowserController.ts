import type { DesktopApi } from '../../contracts/desktop-api';
import type { DatGameQuery } from '../../contracts/dat-browse';

export class DatBrowserController {

  constructor(private readonly api: Pick<DesktopApi, 'getDatCoverage' | 'queryDatGames' | 'getDatGame'>) {}

  public coverage(id: number) {
    return this.api.getDatCoverage(id);
  }

  public page(query: DatGameQuery) {
    return this.api.queryDatGames(query);
  }

  public async detail(id: number) {
    const detail = await this.api.getDatGame(id);
    return { detail, error: detail ? '' : 'Reference game no longer exists.' };
  }

  public async assignedCoverage(catalogues: readonly { id: number }[]) {
    const entries = await Promise.all(
      catalogues.map(async ({ id }) => [id, await this.coverage(id)] as const)
    );
    return Object.fromEntries(entries);
  }

}
