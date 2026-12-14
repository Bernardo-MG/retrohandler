import type { AppSettings, LibraryPreferences, SettingsPatch } from '../../../shared';
import type { ExportPreferences } from '../../../contracts/settings';
import type { SettingsApi } from '../../../desktop-api';
import { ControllerState } from '../../controllers/controller-state';

/** Library preferences remain owned by the library controller, not duplicated here. */
function applicationPreferences({ library: _library, ...settings }: AppSettings) {
  return settings;
}

export class PreferencesController extends ControllerState<Omit<AppSettings, 'library'>> {
  constructor(
    private readonly api: SettingsApi,
    initial: AppSettings,
    private readonly reportError: (message: string) => void
  ) {
    super(applicationPreferences(initial));
  }

  public persistLibrary(library: LibraryPreferences): Promise<void> {
    return this.persist({ library }, 'library');
  }

  public readonly rememberExport = (value: ExportPreferences): void => {
    this.update({ export: value });
    void this.persist({ export: value }, 'export');
  };

  public readonly applyPreferences = (next: AppSettings): void => {
    this.update(applicationPreferences(next));
  };

  private async persist(patch: SettingsPatch, section: 'library' | 'export'): Promise<void> {
    try {
      await this.api.saveSettings(patch);
    } catch (reason) {
      this.reportError(`Could not save ${section} preferences: ${String(reason)}`);
    }
  }
}
