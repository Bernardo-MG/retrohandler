import type { RomSourceInfo } from '../../../shared';
import { ControllerState } from '../../controllers/controller-state';

interface SourceState {
  editing: string | null;
  label: string;
  saving: boolean;
  error: string;
}
export interface SourceActions {
  rename(source: string, label: string): Promise<void>;
  remove(source: string): Promise<void>;
}

export class SourceController extends ControllerState<SourceState> {
  constructor(private readonly confirm: (message: string) => boolean) {
    super({ editing: null, label: '', saving: false, error: '' });
  }

  public readonly setLabel = (label: string): void => this.update({ label });
  public readonly beginRename = (romSource: RomSourceInfo): void => {
    this.update({ editing: romSource.rootPath, label: romSource.label, error: '' });
  };
  public readonly cancelRename = (): void => this.update({ editing: null });

  public async saveName(
    romSource: RomSourceInfo,
    busy: boolean,
    rename: SourceActions['rename']
  ): Promise<void> {
    const { saving, label } = this.getSnapshot();
    if (saving || busy) {
      return;
    }
    this.update({ saving: true, error: '' });
    try {
      await rename(romSource.rootPath, label);
      this.update({ editing: null });
    } catch (reason) {
      this.update({ error: String(reason) });
    } finally {
      this.update({ saving: false });
    }
  }

  public async forget(romSource: RomSourceInfo, remove: SourceActions['remove']): Promise<void> {
    if (
      !this.confirm(`Forget “${romSource.label}” from RetroHandler? Your ROM files will not be deleted.`)
    ) {
      return;
    }
    try {
      await remove(romSource.rootPath);
    } catch (reason) {
      this.update({ error: String(reason) });
    }
  }
}
