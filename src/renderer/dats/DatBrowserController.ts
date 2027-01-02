import type { DesktopApi } from '../../contracts/desktop-api';
import type { DatDefinitionDetails, DatGameRecord } from '../../contracts/dat-browse';
import { ControllerState } from '../controllers/controller-state';

export const pageSize = 50;

interface BrowserState {
  search: string;
  offset: number;
  page: { items: DatGameRecord[]; total: number } | null;
  selected: number | null;
  detail: DatDefinitionDetails | null;
  error: string;
  detailError: string;
}

export class DatBrowserController extends ControllerState<BrowserState> {

  private pageRevision = 0;
  private detailRevision = 0;

  constructor(private readonly api: Pick<DesktopApi, 'queryDatGames' | 'getDatGame'>) {
    super({
      search: '',
      offset: 0,
      page: null,
      selected: null,
      detail: null,
      error: '',
      detailError: ''
    });
  }

  public async loadPage(id: number) {
    const revision = ++this.pageRevision;
    const { search, offset } = this.getSnapshot();
    this.update({ page: null, error: '' });
    try {
      const page = await this.api.queryDatGames({
        datId: id,
        search,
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

  public changeQuery(id: number, patch: Partial<Pick<BrowserState, 'search' | 'offset'>>) {
    void this.setSelected(null);
    this.update({ offset: 0, ...patch });
    return this.loadPage(id);
  }

  public dispose() {
    this.pageRevision++;
    this.detailRevision++;
  }

}
