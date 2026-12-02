import type { PluginActionInfo, PluginActionResult } from '../../plugins/contracts';
import { ExclusiveOperation } from '../components/concurrency/exclusive-operation';
import { isRegistryId } from '../components/registry';
import { throwIfCancelled } from '../utils/cancellation';

export interface OperationControl {
  signal: AbortSignal;
  reportProgress(message: string): void;
}

type OperationFileFormat = { name: string; extensions: string[] };

export type PluginAction = PluginActionInfo &
  (
    | {
        input: 'none';
        run(control: OperationControl): Promise<PluginActionResult | null>;
      }
    | {
        input: 'file';
        fileFormat: OperationFileFormat;
        run(file: string, control: OperationControl): Promise<PluginActionResult | null>;
      }
  );

type RegisteredActions = {
  entries: Map<string, PluginAction>;
  execution: ExclusiveOperation;
};

/** Dispatch only registered actions; a plugin owns its labels, input requirements and results. */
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

  public requiredFileFormat(pluginId: string, actionId: string): OperationFileFormat | null {
    const action = this.actions.get(pluginId)?.entries.get(actionId);
    if (!action) {
      throw new Error('Unknown plugin action.');
    }
    return action.input === 'file'
      ? { name: action.fileFormat.name, extensions: [...action.fileFormat.extensions] }
      : null;
  }

  public async run(
    pluginId: string,
    actionId: string,
    control: OperationControl,
    file?: string
  ): Promise<PluginActionResult | null> {
    const registered = this.actions.get(pluginId);
    const action = registered?.entries.get(actionId);
    if (!registered || !action) {
      throw new Error('Unknown plugin action.');
    }
    return registered.execution.run(() => {
      throwIfCancelled(control.signal);
      if (action.input === 'none') {
        if (file !== undefined) {
          throw new Error('This operation does not accept a file.');
        }
        return action.run(control);
      }
      if (typeof file !== 'string' || !file.trim() || file.includes('\0')) {
        throw new Error('A valid input file is required for this operation.');
      }
      return action.run(file, control);
    });
  }
}
