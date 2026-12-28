import type { AppSettings, LibraryPreferences, SettingsPatch } from '../../contracts/settings/settings';
import type { StorageInfo } from '../../contracts/settings/storage';
import type { SettingsApi } from '../../contracts/desktop-api';
import type { MetadataCatalogueApi } from '../../contracts/plugins/metadata-catalogue';
import type { ExporterApi } from '../../contracts/plugins/export';
import { ControllerState } from '../controllers/controller-state';
import { formatSize } from '../utils/format-size';

interface SettingsState {
  draft: AppSettings;
  storage: StorageInfo | null;
  storageLoading: boolean;
  storageError: string;
  notice: string;
  error: string;
  busy: boolean;
  confirmReset: boolean;
}

export class SettingsController extends ControllerState<SettingsState> {

  private storageRequest = 0;

  constructor(
    private readonly api: SettingsApi &
      Pick<ExporterApi, 'chooseExportFolder'> &
      Pick<MetadataCatalogueApi, 'clearMetadataCatalogue'>,
    settings: AppSettings
  ) {
    super({
      draft: settings,
      storage: null,
      storageLoading: true,
      storageError: '',
      notice: '',
      error: '',
      busy: false,
      confirmReset: false
    });
  }

  // Event handlers

  public readonly cancelReset = (): void => this.update({ confirmReset: false });

  public readonly changeArtwork = (includeArtwork: boolean): void => this.updateExport({ includeArtwork });

  public readonly changeMetadataArtwork = (artwork: AppSettings['metadata']['artwork']): void => {
    this.changeDraft({ metadata: { ...this.getSnapshot().draft.metadata, artwork } });
  };

  public readonly changeMetadataStart = (startWith: AppSettings['metadata']['startWith']): void => {
    this.changeDraft({ metadata: { ...this.getSnapshot().draft.metadata, startWith } });
  };

  public readonly chooseDestination = async (): Promise<void> => {
    if (this.getSnapshot().busy) {
      return;
    }
    this.update({ busy: true, error: '' });
    try {
      const destination = await this.api.chooseExportFolder();
      if (destination) {
        this.updateExport({ destination });
      }
    } catch (reason) {
      this.update({ error: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  };

  public readonly clearCatalogue = async (providerId: string): Promise<void> => {
    if (this.getSnapshot().busy) {
      return;
    }
    this.update({ busy: true, storageError: '', notice: '' });
    try {
      const removed = await this.api.clearMetadataCatalogue(providerId);
      this.update({ notice: removed ? 'Catalogue removed.' : 'No catalogue removed.' });
      await this.refreshStorage();
    } catch (reason) {
      this.update({ storageError: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  };

  public readonly clearDestination = (): void => this.updateExport({ destination: '' });

  public readonly clearFilters = (): void => this.updateLibrary({ search: '', identification: null });

  public readonly clearMappings = (): void => this.updateExport({ overrides: {} });

  public readonly openStorageFolder = async (): Promise<void> => {
    if (this.getSnapshot().busy) {
      return;
    }
    this.update({ busy: true, storageError: '' });
    try {
      await this.api.openStorageFolder();
    } catch (reason) {
      this.update({ storageError: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  };

  public readonly removeMapping = (systemId: string): void => {
    const overrides = { ...this.getSnapshot().draft.export.overrides };
    delete overrides[systemId];
    this.updateExport({ overrides });
  };

  public readonly requestReset = (): void => this.update({ confirmReset: true });

  public reset(onSaved: (settings: AppSettings) => void): Promise<void> {
    return this.persist(() => this.api.resetSettings(), onSaved);
  }

  public save(onSaved: (settings: AppSettings) => void): Promise<void> {
    const { library, export: exportPreferences, metadata } = this.getSnapshot().draft;
    const patch: SettingsPatch = { library, export: exportPreferences, metadata };
    return this.persist(() => this.api.saveSettings(patch), onSaved);
  }

  // Data loading

  public readonly refreshStorage = async (signal?: AbortSignal): Promise<void> => {
    const request = ++this.storageRequest;
    const currentRequest = () => !signal?.aborted && request === this.storageRequest;
    this.update({ storageLoading: true, storageError: '' });
    try {
      const storage = await this.api.getStorageInfo();
      if (currentRequest()) {
        this.update({ storage });
      }
    } catch (reason) {
      if (currentRequest()) {
        this.update({ storage: null, storageError: String(reason) });
      }
    } finally {
      if (currentRequest()) {
        this.update({ storageLoading: false });
      }
    }
  };

  // Public methods

  public readonly cleanup = async (): Promise<void> => {
    if (this.getSnapshot().busy) {
      return;
    }
    this.update({ busy: true, storageError: '', notice: '' });
    try {
      const receipt = await this.api.cleanupArtworkCache();
      this.update({
        notice:
          receipt.removedFiles || receipt.failedFiles
            ? `${receipt.removedFiles} files removed (${formatSize(receipt.removedBytes)} reclaimed).${receipt.failedFiles ? ` ${receipt.failedFiles} files could not be removed.` : ''}`
            : 'No files removed.'
      });
      await this.refreshStorage();
    } catch (reason) {
      this.update({ storageError: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  };

  public readonly updateLibrary = (patch: Partial<LibraryPreferences>): void => {
    this.changeDraft({ library: { ...this.getSnapshot().draft.library, ...patch } });
  };

  // Private methods

  private changeDraft(patch: Partial<AppSettings>): void {
    this.update({ draft: { ...this.getSnapshot().draft, ...patch } });
  }

  private async persist(
    operation: () => Promise<AppSettings>,
    onSaved: (settings: AppSettings) => void
  ): Promise<void> {
    if (this.getSnapshot().busy) {
      return;
    }
    this.update({ busy: true, error: '' });
    try {
      onSaved(await operation());
    } catch (reason) {
      this.update({ error: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  }

  private updateExport(patch: Partial<AppSettings['export']>): void {
    this.changeDraft({ export: { ...this.getSnapshot().draft.export, ...patch } });
  }

}
