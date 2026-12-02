import type { PluginActionInfo, PluginActionResult } from '../../shared';
import { ExclusiveOperation } from '../components/concurrency/exclusive-operation';
import { isRegistryId } from '../components/registry';
import { throwIfCancelled } from '../utils/cancellation';

export interface OperationControl {
  signal: AbortSignal;
  reportProgress(message: string): void;
}

type FileSelectionFilter = { name: string; extensions: string[] };
type FileSelector = (filter: FileSelectionFilter) => Promise<string | null>;

export type PluginAction = PluginActionInfo &
  (
    | {
        input: 'none';
        run(control: OperationControl): Promise<PluginActionResult | null>;
      }
    | {
        input: 'file';
        fileFilter: FileSelectionFilter;
        run(file: string, control: OperationControl): Promise<PluginActionResult | null>;
      }
  );

type RegisteredActions = {
  entries: Map<string, PluginAction>;
  execution: ExclusiveOperation;
};

/** Dispatch only registered actions; a plugin owns its labels, file filters and results. */
export class PluginActionService {
  private readonly actions = new Map<string, RegisteredActions>();

  public register(pluginId: string, actions: readonly PluginAction[]): void {
    if (!isRegistryId(pluginId) || this.actions.has(pluginId)) {
      throw new Error('Invalid or duplicate plugin action registration.');
    }
    const entries = new Map<string, PluginAction>();
    for (const action of actions) {
      if (!isRegistryId(action.id) || !action.label.trim() || entries.has(action.id)) {
        throw new Error('Invalid or duplicate plugin action.');
      }
      entries.set(action.id, action);
    }
    this.actions.set(pluginId, {
      entries,
      execution: new ExclusiveOperation('A plugin action is already running.')
    });
  }

  public list(pluginId: string): PluginActionInfo[] {
    return Array.from(this.actions.get(pluginId)?.entries.values() ?? [], ({ id, label, description }) => ({
      id,
      label,
      description
    }));
  }

  public async run(
    pluginId: string,
    actionId: string,
    control: OperationControl,
    selectFile?: FileSelector
  ): Promise<PluginActionResult | null> {
    const registered = this.actions.get(pluginId);
    const action = registered?.entries.get(actionId);
    if (!registered || !action) {
      throw new Error('Unknown plugin action.');
    }
    return registered.execution.run(async () => {
      throwIfCancelled(control.signal);
      if (action.input === 'none') {
        return action.run(control);
      }
      if (!selectFile) {
        throw new Error('File selection is required for this operation.');
      }
      const file = await selectFile(action.fileFilter);
      throwIfCancelled(control.signal);
      return file ? action.run(file, control) : null;
    });
  }
}
