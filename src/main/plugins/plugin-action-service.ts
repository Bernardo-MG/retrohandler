import type { PluginActionInfo, PluginActionResult } from '../../shared';
import { ExclusiveOperation } from '../components/concurrency/exclusive-operation';
import { isCapabilityId } from '../utils/capability-identity';
import { throwIfCancelled } from '../utils/cancellation';

export interface PluginActionContext {
  signal: AbortSignal;
  reportProgress(message: string): void;
  selectFile(filter: { name: string; extensions: string[] }): Promise<string | null>;
}

export interface PluginAction extends PluginActionInfo {
  run(context: PluginActionContext): Promise<PluginActionResult | null>;
}

type RegisteredActions = {
  entries: Map<string, PluginAction>;
  execution: ExclusiveOperation;
};

/** Dispatch only registered actions; a plugin owns its labels, file filters and results. */
export class PluginActionService {
  private readonly actions = new Map<string, RegisteredActions>();

  public register(pluginId: string, actions: readonly PluginAction[]): void {
    if (!isCapabilityId(pluginId) || this.actions.has(pluginId)) {
      throw new Error('Invalid or duplicate plugin action registration.');
    }
    const entries = new Map<string, PluginAction>();
    for (const action of actions) {
      if (!isCapabilityId(action.id) || !action.label.trim() || entries.has(action.id)) {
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
    context: PluginActionContext
  ): Promise<PluginActionResult | null> {
    const registered = this.actions.get(pluginId);
    const action = registered?.entries.get(actionId);
    if (!registered || !action) {
      throw new Error('Unknown plugin action.');
    }
    return registered.execution.run(() => {
      throwIfCancelled(context.signal);
      return action.run(context);
    });
  }
}
