import type { MetadataCatalogueManager } from '../plugins/capabilities';
import { lstatSync } from 'node:fs';
import type { ArtworkCleanupResult, StorageInfo } from '../../contracts/settings/storage';
import type { ArtworkReferences } from '../../domain/repositories/artwork';
import type { ImageCache } from '../components/images';

export class StorageService {

  constructor(
    private readonly databasePath: string,
    private readonly settingsPath: string,
    private readonly artwork: Pick<ImageCache, 'root' | 'inspect' | 'cleanup'>,
    private readonly references: ArtworkReferences,
    private readonly catalogues: () => readonly MetadataCatalogueManager[] = () => []
  ) {}

  // Public methods

  public async cleanup(confirm: (info: StorageInfo) => Promise<boolean>): Promise<ArtworkCleanupResult> {
    const info = this.inspect();
    if (!info.reclaimableFiles || !(await confirm(info))) {
      return { removedFiles: 0, removedBytes: 0, failedFiles: 0 };
    }
    // Refresh references after confirmation without yielding before deletion.
    return this.artwork.cleanup(this.references.getReferencedArtworkIds());
  }

  public inspect(): StorageInfo {
    const { cacheFiles, cacheBytes, ...reclaimable } = this.artwork.inspect(
      this.references.getReferencedArtworkIds()
    );
    return {
      providerCaches: this.catalogues().flatMap((provider) =>
        provider.getCatalogueBytes
          ? [
              {
                id: provider.id,
                name: provider.name,
                bytes: provider.getCatalogueBytes(),
                ...(provider.clearCatalogue ? { clearable: true } : {})
              }
            ]
          : []
      ),
      databasePath: this.databasePath,
      databaseBytes: this.databaseBytes(),
      settingsPath: this.settingsPath,
      artworkPath: this.artwork.root,
      artworkFiles: cacheFiles,
      artworkBytes: cacheBytes,
      ...reclaimable
    };
  }

  // Private methods

  private databaseBytes(): number | null {
    let bytes = 0;
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const stats = lstatSync(`${this.databasePath}${suffix}`, { throwIfNoEntry: false });
      if (stats && !stats.isFile()) {
        return null;
      }
      if (!stats && !suffix) {
        return null;
      }
      bytes += stats?.size ?? 0;
    }
    return bytes;
  }

}
