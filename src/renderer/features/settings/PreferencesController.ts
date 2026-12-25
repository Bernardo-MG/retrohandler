import type { AppSettings, ExportPreferences } from '../../../contracts/settings';
import type { SettingsApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';

/** Own the saved settings snapshot, separately from editable form and library filters. */
export class PreferencesController extends ControllerState<AppSettings> {
  private pending: Promise<void> = Promise.resolve();

  constructor(
    private readonly api: Pick<SettingsApi, 'saveSettings'>,
    initial: AppSettings,
    private readonly reportError: (message: string) => void
  ) {
    super(initial);
  }

  public readonly rememberExport = (value: ExportPreferences): void => {
    this.pending = this.pending.then(async () => {
      if (JSON.stringify(value) === JSON.stringify(this.getSnapshot().export)) {
        return;
      }
      try {
        this.update(await this.api.saveSettings({ export: value }));
      } catch (reason) {
        this.reportError(`Could not save export preferences: ${String(reason)}`);
      }
    });
  };

  public settled(): Promise<void> {
    return this.pending;
  }

  public applyPreferences(next: AppSettings): void {
    this.update(next);
  }
}
