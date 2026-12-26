import type {
  SystemCatalogueDefinition,
  SystemConfigurationSnapshot,
  SystemDefinition
} from '../../contracts/systems';
import type { SystemsApi } from '../../contracts/desktop-api';
import { ControllerState } from '../controllers/controller-state';
import { newSystem, replaceSystem } from './system-management-model';

interface SystemsState {
  saved: SystemCatalogueDefinition | null;
  draft: SystemCatalogueDefinition | null;
  selected: string;
  busy: boolean;
  error: string;
  warning: string | null;
  confirmReset: boolean;
  notice: string;
}

export class SystemManagementController extends ControllerState<SystemsState> {

  private loadRevision = 0;

  constructor(private readonly api: SystemsApi) {
    super({
      saved: null,
      draft: null,
      selected: '',
      busy: false,
      error: '',
      warning: null,
      confirmReset: false,
      notice: ''
    });
  }

  // Event handlers

  public readonly add = (): void => {
    const { draft, busy, warning } = this.getSnapshot();
    if (!draft || busy || warning) {
      return;
    }
    const system = newSystem(draft);
    this.update({
      draft: { ...draft, systems: [...draft.systems, system] },
      selected: system.id,
      notice: ''
    });
  };

  public readonly cancelReset = (): void => this.update({ confirmReset: false });

  public readonly changeSystem = (system: SystemDefinition): void => {
    const { draft, busy, warning } = this.getSnapshot();
    if (draft && !busy && !warning) {
      this.update({ draft: replaceSystem(draft, system), notice: '' });
    }
  };

  public readonly discard = (): void => {
    const { saved, selected, busy } = this.getSnapshot();
    if (busy) {
      return;
    }
    this.update({
      draft: saved,
      selected: saved?.systems.find((system) => system.id === selected)?.id ?? saved?.systems[0]?.id ?? '',
      error: '',
      notice: '',
      confirmReset: false
    });
  };

  public readonly requestReset = (): void => this.update({ confirmReset: true });

  public readonly reset = (): Promise<void> => this.commit(true);

  public readonly save = (): Promise<void> => this.commit(false);

  public readonly select = (selected: string): void => this.update({ selected });

  // Data loading

  public readonly load = async (signal?: AbortSignal): Promise<void> => {
    if (signal?.aborted || this.getSnapshot().busy || this.isDirty()) {
      return;
    }
    const revision = ++this.loadRevision;
    const active = () => revision === this.loadRevision && !signal?.aborted && !this.isDirty();
    try {
      const snapshot = await this.api.getSystemConfiguration();
      if (active()) {
        this.accept(snapshot);
      }
    } catch (reason) {
      if (active()) {
        this.update({ error: String(reason) });
      }
    }
  };

  // Public methods

  public isDirty(): boolean {
    const { draft, saved } = this.getSnapshot();
    return JSON.stringify(draft) !== JSON.stringify(saved);
  }

  // Private methods

  private accept(snapshot: SystemConfigurationSnapshot, notice = ''): void {
    const { catalogue, warning } = snapshot;
    const { selected } = this.getSnapshot();
    this.update({
      saved: catalogue,
      draft: catalogue,
      selected: catalogue.systems.some((system) => system.id === selected)
        ? selected
        : (catalogue.systems[0]?.id ?? ''),
      warning,
      confirmReset: false,
      notice
    });
  }

  private async commit(reset: boolean): Promise<void> {
    const { draft, busy, warning } = this.getSnapshot();
    if (!draft || busy || warning) {
      return;
    }
    this.loadRevision++;
    this.update({ busy: true, error: '', notice: '' });
    try {
      const snapshot = reset
        ? await this.api.resetSystemConfiguration()
        : await this.api.saveSystemConfiguration(draft);
      this.accept(snapshot, reset ? 'Default systems restored.' : 'System configuration saved.');
    } catch (reason) {
      this.update({ error: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  }

}
