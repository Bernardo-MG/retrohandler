import path from 'node:path';
import type { ExportReceipt } from '../../../../contracts/plugins/export';
import { FileBatch } from '../../../components/file-operations/file-batch';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import type { ImageCache } from '../../../components/images';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import { retroPiePaths } from './retropie-paths';
import {
  SystemExportError,
  type Exporter,
  type ExportValidator,
  type SystemExport
} from '../../capabilities';
import { retroPieConfiguration } from './retropie-configuration';
import { RetroPieValidator } from './retropie-validator';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import type { LibraryEntry } from '../../../../shared';

const MAX_XML_BYTES = 32 * 1024 * 1024;
const MAX_SYSTEM_BYTES = 256 * 1024 * 1024;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Validate and export RetroPie metadata; ROMs are references only. */
export class RetroPie implements Exporter, ExportValidator {
  public readonly id = retroPieConfiguration.id;
  public readonly name = retroPieConfiguration.name;

  private readonly validator: RetroPieValidator;

  constructor(
    private readonly artwork: ImageCache,
    systems: () => SystemCatalogue = createDefaultSystemCatalogue,
    mappings: () => Readonly<Partial<Record<string, string>>> = () => retroPieConfiguration.defaults
  ) {
    this.validator = new RetroPieValidator(systems, mappings);
  }

  public validate(entries: readonly LibraryEntry[], overrides: Readonly<Record<string, string>>) {
    return this.validator.validate(entries, overrides);
  }

  public validateSystem(system: SystemExport): void {
    this.validator.validateSystem(system);
  }

  public async export({
    destination,
    systemId,
    entries,
    includeArtwork
  }: SystemExport): Promise<ExportReceipt> {
    const batch = new FileBatch(destination, MAX_SYSTEM_BYTES);
    const warnings: string[] = [];
    const artworkIds = new Set(
      includeArtwork
        ? entries.map((entry) => entry.metadata?.artworkId).filter((id) => id !== null && id !== undefined)
        : []
    );
    const availableArtworks = await this.stageArtwork(destination, systemId, artworkIds, batch, warnings);
    const games = entries.map((entry) => {
      const id = entry.metadata?.artworkId;
      return { entry, image: id && availableArtworks.has(id) ? id : null };
    });
    await this.stageGamelist(destination, systemId, games, batch);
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
    destination: FileDestination,
    systemId: string,
    artworkIds: ReadonlySet<string>,
    batch: FileBatch,
    warnings: string[]
  ): Promise<Set<string>> {
    const availableArtworks = new Set<string>();
    const root = retroPiePaths.system(systemId);
    for (const id of artworkIds) {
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
    destination: FileDestination,
    systemId: string,
    games: readonly RetroPieGame[],
    batch: FileBatch
  ): Promise<void> {
    const target = path.posix.join(retroPiePaths.system(systemId), retroPiePaths.gamelist);
    const previous = await destination.readFile(target, MAX_XML_BYTES);
    const gamelist = new RetroPieGameList(systemId);
    const xml =
      previous === null ? gamelist.generate(games) : gamelist.merge(games, UTF8_DECODER.decode(previous));
    const content = Buffer.from(xml, 'utf8');
    await batch.add({ path: target, content, previous, maxBytes: MAX_XML_BYTES });
  }
}
