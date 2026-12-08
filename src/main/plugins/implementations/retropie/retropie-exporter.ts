import path from 'node:path';
import type { ExportReceipt } from '../../../../contracts/plugins/export';
import { FileBatch } from '../../../components/file-operations/file-batch';
import type { ImageCache } from '../../../components/images';
import { RetroPieGameList } from './retropie-gamelist';
import { retroPiePaths } from './retropie-paths';
import { SystemExportError, type Exporter, type SystemExport } from '../../capabilities';
import { retroPieIdentity } from '../../identities';

const MAX_XML_BYTES = 32 * 1024 * 1024;
const MAX_SYSTEM_BYTES = 256 * 1024 * 1024;

/** Export one destination system; ROMs are references only. */
export class RetroPieExporter implements Exporter {
  public readonly id = retroPieIdentity.id;
  public readonly name = retroPieIdentity.name;

  constructor(private readonly artwork: Pick<ImageCache, 'read' | 'maxImageBytes'>) {}

  public async export(system: SystemExport): Promise<ExportReceipt> {
    const batch = new FileBatch(system.destination, MAX_SYSTEM_BYTES);
    const warnings: string[] = [];
    const availableArtworks = system.includeArtwork
      ? await this.stageArtwork(system, batch, warnings)
      : new Set<string>();
    await this.stageGamelist(system, batch, availableArtworks);
    try {
      await batch.write();
    } catch (error) {
      if (batch.copied || batch.backups.length) {
        throw new SystemExportError({ copied: batch.copied, backups: batch.backups, warnings }, error);
      }
      throw error;
    }
    return { copied: batch.copied, warnings, ...(batch.backups.length ? { backups: batch.backups } : {}) };
  }

  private async stageArtwork(
    { destination, directory, entries }: SystemExport,
    batch: FileBatch,
    warnings: string[]
  ): Promise<Set<string>> {
    const availableArtworks = new Set<string>();
    const root = retroPiePaths.system(directory);
    const ids = new Set(
      entries.map((entry) => entry.metadata?.artworkId).filter((id) => id !== null && id !== undefined)
    );
    for (const id of ids) {
      const image = await this.artwork.read(id).catch(() => null);
      if (image === null) {
        warnings.push(`Cached artwork unavailable: ${id}`);
      } else {
        const target = path.posix.join(root, retroPiePaths.artwork(id));
        const maxBytes = this.artwork.maxImageBytes;
        const previous = await destination.readFile(target, maxBytes);
        if (previous !== null && !previous.equals(image.body)) {
          throw new Error(`Existing artwork differs from cached artwork: ${target}`);
        }
        await batch.add({ path: target, content: image.body, previous, maxBytes });
        availableArtworks.add(id);
      }
    }
    return availableArtworks;
  }

  private async stageGamelist(
    { destination, directory, entries }: SystemExport,
    batch: FileBatch,
    availableArtworks: ReadonlySet<string>
  ): Promise<void> {
    const games = entries.map((entry) => {
      const id = entry.metadata?.artworkId;
      return { entry, image: id && availableArtworks.has(id) ? id : null };
    });
    const target = path.posix.join(retroPiePaths.system(directory), retroPiePaths.gamelist);
    const previous = await destination.readFile(target, MAX_XML_BYTES);
    const content = new RetroPieGameList(directory).generateOrMerge(games, previous);
    await batch.add({ path: target, content, previous, maxBytes: MAX_XML_BYTES });
  }
}
