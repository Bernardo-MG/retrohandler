import type {
  MappingConfigurationSnapshot,
  PluginConfigurationApi
} from '../../contracts/plugins/configuration';
import type { MetadataProviderApi } from '../../contracts/plugins/metadata';
import type { LibraryApi } from '../../contracts/library/library-api';
import type { ExporterApi } from '../../contracts/plugins/export';
import { ControllerState } from '../controllers/controller-state';
import {
  managedPlugins,
  mappingRows,
  mappingValues,
  mappingsChanged,
  type ManagedPluginInfo,
  type MappingRow
} from './plugin-management-model';

type PluginsApi = PluginConfigurationApi &
  MetadataProviderApi &
  Pick<LibraryApi, 'listArtworkProviders'> &
  Pick<ExporterApi, 'listExporters'>;

interface PluginManagementState {
  plugins: ManagedPluginInfo[];
  selected: string;
  saved: MappingConfigurationSnapshot | null;
  rows: MappingRow[];
  busy: boolean;
  error: string;
  notice: string;
  confirmReset: boolean;
}

export class PluginManagementController extends ControllerState<PluginManagementState> {

  private loadGeneration = 0;
  private loading = false;
  private nextKey = 0;

  constructor(private readonly api: PluginsApi) {
    super({
      plugins: [],
      selected: '',
      saved: null,
      rows: [],
      busy: false,
      error: '',
      notice: '',
      confirmReset: false
    });
  }

  // Event handlers

  public readonly add = (): void => {
    if (this.editable()) {
      this.update({
        rows: [...this.getSnapshot().rows, { key: this.nextKey++, systemId: '', value: '' }],
        notice: ''
      });
    }
  };

  public readonly cancelReset = (): void => this.update({ confirmReset: false });

  public readonly changeRow = (key: number, patch: Partial<Pick<MappingRow, 'systemId' | 'value'>>): void => {
    if (this.editable()) {
      this.update({
        rows: this.getSnapshot().rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
        notice: ''
      });
    }
  };

  public readonly discard = (): void => {
    const { saved, busy } = this.getSnapshot();
    if (!busy) {
      this.update({ error: '' });
      this.accept(saved);
    }
  };

  public readonly remove = (key: number): void => {
    if (this.editable()) {
      this.update({ rows: this.getSnapshot().rows.filter((row) => row.key !== key), notice: '' });
    }
  };

  public readonly requestReset = (): void => {
    if (this.editable()) {
      this.update({ confirmReset: true });
    }
  };

  public readonly reset = (): Promise<void> => this.commit(true);

  public readonly save = (): Promise<void> => this.commit(false);

  public readonly select = async (id: string): Promise<void> => {
    const { busy, plugins, selected, confirmReset } = this.getSnapshot();
    const plugin = plugins.find((entry) => entry.id === id);
    if (busy || confirmReset || this.isDirty() || !plugin || id === selected) {
      return;
    }
    this.update({ busy: true, error: '', notice: '', confirmReset: false });
    try {
      const snapshot = plugin.configurable ? await this.api.getPluginConfiguration(id) : null;
      this.accept(snapshot, '', plugins, id);
    } catch (reason) {
      this.update({ error: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  };

  // Data loading

  public readonly load = async (signal?: AbortSignal): Promise<void> => {
    const { busy, confirmReset } = this.getSnapshot();
    if (signal?.aborted || this.isDirty() || confirmReset || (busy && !this.loading)) {
      return;
    }
    // React strict mode can replace an in-flight mount request. Only the latest request may update state.
    const generation = ++this.loadGeneration;
    const active = () => generation === this.loadGeneration && !signal?.aborted;
    this.loading = true;
    this.update({ busy: true, error: '', notice: '', confirmReset: false });
    try {
      const [metadata, artwork, exporters, configurations] = await Promise.all([
        this.api.listMetadataProviders(),
        this.api.listArtworkProviders(),
        this.api.listExporters(),
        this.api.listPluginConfigurations()
      ]);
      const plugins = managedPlugins(metadata, artwork, exporters, configurations);
      if (!active()) {
        return;
      }
      const selected = plugins.find((plugin) => plugin.id === this.getSnapshot().selected) ?? plugins[0];
      const snapshot = selected?.configurable ? await this.api.getPluginConfiguration(selected.id) : null;
      if (active()) {
        this.accept(snapshot, '', plugins, selected?.id ?? '');
      }
    } catch (reason) {
      if (active()) {
        this.update({ error: String(reason) });
      }
    } finally {
      if (generation === this.loadGeneration) {
        this.loading = false;
        this.update({ busy: false });
      }
    }
  };

  // Public methods

  public readonly canSelect = (): boolean => {
    const { busy, confirmReset } = this.getSnapshot();
    return !busy && !confirmReset && !this.isDirty();
  };

  public readonly editable = (): boolean => {
    const { busy, saved, confirmReset } = this.getSnapshot();
    return !busy && saved !== null && !saved.warning && !confirmReset;
  };

  public readonly isDirty = (): boolean => {
    const { rows, saved } = this.getSnapshot();
    return saved !== null && mappingsChanged(rows, saved.mappings);
  };

  // Private methods

  private accept(
    saved: MappingConfigurationSnapshot | null,
    notice = '',
    plugins = this.getSnapshot().plugins,
    selected = this.getSnapshot().selected
  ): void {
    if (saved && saved.pluginId !== selected) {
      throw new Error('Plugin configuration does not match the selected plugin.');
    }
    const rows = saved ? mappingRows(saved.mappings) : [];
    this.nextKey = rows.length;
    this.update({ plugins, selected, saved, rows, notice, confirmReset: false });
  }

  private async commit(reset: boolean): Promise<void> {
    const { busy, saved, selected, rows, confirmReset } = this.getSnapshot();
    if (busy || !saved || saved.warning || (reset ? !confirmReset : confirmReset || !this.isDirty())) {
      return;
    }
    this.update({ busy: true, error: '', notice: '' });
    try {
      const snapshot = reset
        ? await this.api.resetPluginConfiguration(selected)
        : await this.api.savePluginConfiguration(selected, mappingValues(rows, saved.kind));
      this.accept(snapshot, reset ? 'Default plugin configuration restored.' : 'Plugin configuration saved.');
    } catch (reason) {
      this.update({ error: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  }

}
