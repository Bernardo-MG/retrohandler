import type { PluginConfigurationApi } from '../../../contracts/plugins/configuration';
import { ControllerState } from '../../controllers/controller-state';

interface ExportConfigurationState {
  exporterId: string;
  status: 'idle' | 'loading' | 'ready' | 'error';
  mappings: Readonly<Record<string, string>>;
  warning: string | null;
  error: string;
}

/** Read the selected exporter's configuration without publishing superseded requests. */
export class ExportConfigurationController extends ControllerState<ExportConfigurationState> {
  private generation = 0;

  constructor(
    private readonly api: Pick<PluginConfigurationApi, 'listPluginConfigurations' | 'getPluginConfiguration'>
  ) {
    super({ exporterId: '', status: 'idle', mappings: {}, warning: null, error: '' });
  }

  public async load(exporterId: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      return;
    }
    const generation = ++this.generation;
    const active = () => generation === this.generation && !signal.aborted;
    this.update({
      exporterId,
      status: !exporterId ? 'idle' : 'loading',
      mappings: {},
      warning: null,
      error: ''
    });
    if (!exporterId) {
      return;
    }
    try {
      const configurations = await this.api.listPluginConfigurations();
      if (!active()) {
        return;
      }
      if (!configurations.some(({ id }) => id === exporterId)) {
        this.update({ status: 'ready' });
        return;
      }
      const snapshot = await this.api.getPluginConfiguration(exporterId);
      if (!active()) {
        return;
      }
      if (snapshot.pluginId !== exporterId) {
        throw new Error('Exporter configuration does not match the selected exporter.');
      }
      const mappings = Object.fromEntries(
        Object.entries(snapshot.mappings).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      );
      this.update({ status: 'ready', mappings, warning: snapshot.warning });
    } catch (reason) {
      if (active()) {
        this.update({ status: 'error', error: `Could not load exporter configuration: ${String(reason)}` });
      }
    }
  }
}
