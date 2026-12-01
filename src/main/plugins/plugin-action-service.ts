import type { PluginActionInfo, PluginActionResult } from '../../shared';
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

/** Dispatch only registered actions; a plugin owns its labels, file filters and results. */
export class PluginActionService {
  private readonly actions = new Map<string, Map<string, PluginAction>>();
  private readonly running = new Set<string>();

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
    this.actions.set(pluginId, entries);
  }

  public list(pluginId: string): PluginActionInfo[] {
    return Array.from(this.actions.get(pluginId)?.values() ?? [], ({ id, label, description }) => ({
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
    const action = this.actions.get(pluginId)?.get(actionId);
    if (!action) {
      throw new Error('Unknown plugin action.');
    }
    if (this.running.has(pluginId)) {
      throw new Error('A plugin action is already running.');
    }
    throwIfCancelled(context.signal);
    this.running.add(pluginId);
    try {
      return await action.run(context);
    } finally {
      this.running.delete(pluginId);
    }
  }
}
