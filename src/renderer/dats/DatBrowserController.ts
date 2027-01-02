import type { DesktopApi } from '../../contracts/desktop-api';
import type { DatCoverage, DatGameDetails, DatGameRecord } from '../../contracts/dat-browse';
import type { DatCoverageStatus } from '../../contracts/dat-browse';
import { ControllerState } from '../controllers/controller-state';

export const pageSize = 50;

interface BrowserState {
  coverage: DatCoverage | null;
  filter: DatCoverageStatus | undefined;
  search: string;
  offset: number;
  page: { items: DatGameRecord[]; total: number } | null;
  selected: number | null;
  detail: DatGameDetails | null;
  error: string;
  detailError: string;
  coverageError: string;
}

export class DatBrowserController extends ControllerState<BrowserState> {

  private pageRevision = 0;
  private detailRevision = 0;
  private coverageRevision = 0;

  constructor(private readonly api: Pick<DesktopApi, 'getDatCoverage' | 'queryDatGames' | 'getDatGame'>) {
    super({
      coverage: null,
      filter: undefined,
      search: '',
      offset: 0,
      page: null,
      selected: null,
      detail: null,
      error: '',
      detailError: '',
      coverageError: ''
    });
  }

  public async loadCoverage(id: number) {
    const revision = ++this.coverageRevision;
    this.update({ coverage: null, coverageError: '' });
    try {
      const coverage = await this.api.getDatCoverage(id);
      if (revision === this.coverageRevision) {
        this.update({ coverage });
      }
    } catch (reason) {
      if (revision === this.coverageRevision) {
        this.update({ coverageError: String(reason) });
      }
    }
  }

  public async loadPage(id: number) {
    const revision = ++this.pageRevision;
    const { search, filter, offset } = this.getSnapshot();
    this.update({ page: null, error: '' });
    try {
      const page = await this.api.queryDatGames({
        datId: id,
        search,
        coverage: filter,
        offset,
        limit: pageSize
      });
      if (revision === this.pageRevision) {
        this.update({ page });
      }
    } catch (reason) {
      if (revision === this.pageRevision) {
        this.update({ error: String(reason) });
      }
    }
  }

  public readonly setSelected = async (selected: number | null) => {
    const revision = ++this.detailRevision;
    this.update({ selected, detail: null, detailError: '' });
    if (selected !== null) {
      try {
        const detail = await this.api.getDatGame(selected);
        if (revision === this.detailRevision) {
          this.update({ detail, detailError: detail ? '' : 'Reference game no longer exists.' });
        }
      } catch (reason) {
        if (revision === this.detailRevision) {
          this.update({ detailError: String(reason) });
        }
      }
    }
  };

  public changeQuery(id: number, patch: Partial<Pick<BrowserState, 'search' | 'filter' | 'offset'>>) {
    void this.setSelected(null);
    this.update({ offset: 0, ...patch });
    return this.loadPage(id);
  }

  public async refreshAfterMatch(id: number) {
    await Promise.all([this.loadCoverage(id), this.changeQuery(id, { offset: 0 })]);
  }

  public dispose() {
    this.pageRevision++;
    this.detailRevision++;
    this.coverageRevision++;
  }

  public async assignedCoverage(catalogues: readonly { id: number }[]) {
    const entries = await Promise.all(
      catalogues.map(async ({ id }) => [id, await this.api.getDatCoverage(id)] as const)
    );
    return Object.fromEntries(entries);
  }

}
