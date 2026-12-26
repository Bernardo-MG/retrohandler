import type {
  AppSettings,
  ExportPreferences,
  LibraryPreferences,
  SettingsPatch
} from '../../contracts/settings/settings';
import type { SettingsApi } from '../../contracts/desktop-api';
import { ControllerState } from '../controllers/controller-state';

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

  // Public methods

  public applyPreferences(next: AppSettings): void {
    this.update(next);
  }

  public readonly rememberExport = (value: ExportPreferences): void => {
    this.remember('export', value);
  };

  public rememberLibrary(value: LibraryPreferences): void {
    this.remember('library', value);
  }

  public settled(): Promise<void> {
    return this.pending;
  }

  // Private methods

  private remember<K extends 'export' | 'library'>(key: K, value: AppSettings[K]): void {
    this.pending = this.pending.then(async () => {
      if (JSON.stringify(value) === JSON.stringify(this.getSnapshot()[key])) {
        return;
      }
      try {
        this.update(await this.api.saveSettings({ [key]: value } as SettingsPatch));
      } catch (reason) {
        this.reportError(`Could not save ${key} preferences: ${String(reason)}`);
      }
    });
  }

}
