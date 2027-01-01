import path from 'node:path';
import type { ExportReceipt } from '../../../../contracts/plugins/export';
import { FileBatch } from '../../../components/filesystem/file-batch';
import type { FileDestination } from '../../../components/filesystem/file-destination';
import type { ImageCache } from '../../../components/images';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import { retroPiePaths } from './retropie-paths';
import {
  FolderExportError,
  type Exporter,
  type ExportValidator,
  type FolderExport
} from '../../capabilities';
import { retroPieConfiguration } from './retropie-configuration';
import { RetroPieValidator } from './retropie-validator';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import type { RomExportEntry } from '../../capabilities';
import { RetroPieArtwork } from './retropie-artwork';
import { RetroPieReference } from './retropie-reference';

const MAX_XML_BYTES = 32 * 1024 * 1024;
const MAX_FOLDER_BYTES = 256 * 1024 * 1024;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Validate and export RetroPie metadata; ROMs are references only. */
export class RetroPie implements Exporter, ExportValidator {

  private readonly validator: RetroPieValidator;

  public readonly description = 'Export collections for RetroPie and EmulationStation.';
  public readonly id = retroPieConfiguration.id;
  public readonly name = retroPieConfiguration.name;

  constructor(
    private readonly artwork: ImageCache,
    systems: () => SystemCatalogue = createDefaultSystemCatalogue,
    mappings: () => Readonly<Partial<Record<string, string>>> = () => retroPieConfiguration.defaults
  ) {
    this.validator = new RetroPieValidator(systems, mappings);
  }

  // Public methods

  public async export({
    destination,
    folder,
    entries,
    includeArtwork
  }: FolderExport): Promise<ExportReceipt> {
    const batch = new FileBatch(destination, MAX_FOLDER_BYTES);
    const warnings: string[] = [];
    const staged = new Map<string, boolean>();
    const games: RetroPieGame[] = [];
    for (const entry of entries) {
      let image: string | null = null;
      let marquee: string | null = null;
      if (includeArtwork) {
        const artwork = new RetroPieArtwork(entry);
        for (const id of artwork.imageCandidates) {
          if (await this.stageArtwork(destination, folder, id, batch, warnings, staged)) {
            image = id;
            break;
          }
        }
        if (
          artwork.marquee &&
          (await this.stageArtwork(destination, folder, artwork.marquee, batch, warnings, staged))
        ) {
          marquee = artwork.marquee;
        }
      }
      const reference = new RetroPieReference(entry);
      if (reference.playlist !== null) {
        const target = path.posix.join(retroPiePaths.folder(folder), reference.name);
        const content = Buffer.from(reference.playlist, 'utf8');
        const previous = await destination.readFile(target, MAX_XML_BYTES);
        await batch.add({ path: target, content, previous, maxBytes: MAX_XML_BYTES });
      }
      games.push({ entry, image, marquee });
    }
    await this.stageGamelist(destination, folder, games, batch);
    try {
      await batch.write();
    } catch (error) {
      if (batch.copied || batch.backups.length) {
        throw new FolderExportError({ copied: batch.copied, backups: batch.backups, warnings }, error);
      }
      throw error;
    }
    return { copied: batch.copied, warnings, ...(batch.backups.length ? { backups: batch.backups } : {}) };
  }

  public validate(entries: readonly RomExportEntry[], overrides: Readonly<Record<string, string>>) {
    return this.validator.validate(entries, overrides);
  }

  public validateFolderExport(folderExport: FolderExport): void {
    this.validator.validateFolderExport(folderExport);
  }

  // Private methods

  private async stageArtwork(
    destination: FileDestination,
    folder: string,
    id: string,
    batch: FileBatch,
    warnings: string[],
    staged: Map<string, boolean>
  ): Promise<boolean> {
    const known = staged.get(id);
    if (known !== undefined) {
      return known;
    }
    const image = await this.artwork.read(id).catch(() => null);
    if (image === null) {
      warnings.push(`Cached artwork unavailable: ${id}`);
      staged.set(id, false);
      return false;
    }
    const target = path.posix.join(retroPiePaths.folder(folder), retroPiePaths.artwork(id));
    const maxBytes = this.artwork.maxImageBytes;
    const previous = await destination.readFile(target, maxBytes);
    if (previous !== null && !previous.equals(image.body)) {
      throw new Error(`Existing artwork differs from cached artwork: ${target}`);
    }
    await batch.add({ path: target, content: image.body, previous, maxBytes });
    staged.set(id, true);
    return true;
  }

  private async stageGamelist(
    destination: FileDestination,
    folder: string,
    games: readonly RetroPieGame[],
    batch: FileBatch
  ): Promise<void> {
    const target = path.posix.join(retroPiePaths.folder(folder), retroPiePaths.gamelist);
    const previous = await destination.readFile(target, MAX_XML_BYTES);
    const gamelist = new RetroPieGameList(folder);
    const xml =
      previous === null ? gamelist.generate(games) : gamelist.merge(games, UTF8_DECODER.decode(previous));
    const content = Buffer.from(xml, 'utf8');
    await batch.add({ path: target, content, previous, maxBytes: MAX_XML_BYTES });
  }

}
