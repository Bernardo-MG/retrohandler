import type { StorageInfo } from '../../contracts/settings/storage';
import type { SettingsApi } from '../../contracts/desktop-api';
import type { MetadataCatalogueApi } from '../../contracts/plugins/metadata-catalogue';
import { ControllerState } from '../controllers/controller-state';
import { formatSize } from '../utils/format-size';

interface SettingsState {
  storage: StorageInfo | null;
  storageLoading: boolean;
  storageError: string;
  notice: string;
  busy: boolean;
}

export class SettingsController extends ControllerState<SettingsState> {

  private storageRequest = 0;

  constructor(
    private readonly api: Pick<SettingsApi, 'getStorageInfo' | 'cleanupArtworkCache' | 'openStorageFolder'> &
      Pick<MetadataCatalogueApi, 'clearMetadataCatalogue'>
  ) {
    super({
      storage: null,
      storageLoading: true,
      storageError: '',
      notice: '',
      busy: false
    });
  }

  // Event handlers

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
      const result = await this.api.cleanupArtworkCache();
      this.update({
        notice:
          result.removedFiles || result.failedFiles
            ? `${result.removedFiles} files removed (${formatSize(result.removedBytes)} reclaimed).${result.failedFiles ? ` ${result.failedFiles} files could not be removed.` : ''}`
            : 'No files removed.'
      });
      await this.refreshStorage();
    } catch (reason) {
      this.update({ storageError: String(reason) });
    } finally {
      this.update({ busy: false });
    }
  };

}
