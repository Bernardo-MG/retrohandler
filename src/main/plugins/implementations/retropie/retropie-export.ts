import path from 'node:path';
import type { ExportOptions, ExportReceipt } from '../../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../../shared';
import { FileWriter } from '../../../components/filesystem/file-writer';
import { isFilenameSegment } from '../../../components/filesystem/filename';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { portablePathKey } from '../../../components/filesystem/paths';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import { isImageId, type ImageCache } from '../../../components/images';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import { retroPiePaths } from './retropie-paths';
import type { RetroPiePlatformResolver } from './retropie-platform-resolver';

const MAX_XML_BYTES = 32 * 1024 * 1024;

/** Export configuration from catalogue entries; ROMs are references only. */
export class RetroPieExport {
  private readonly writer = new FileWriter('retrohandler');

  constructor(
    private readonly artwork: Pick<ImageCache, 'read' | 'maxImageBytes'>,
    private readonly destination: FileDestination,
    private readonly platforms: RetroPiePlatformResolver,
    private readonly options: ExportOptions,
    private readonly games: readonly LibraryEntry[]
  ) {}

  public async execute(): Promise<ExportReceipt> {
    const { gamesBySystem, warnings, skippedRoms } = this.collectGames();
    const receipt = { copied: 0, warnings, skippedRoms };
    const backups: string[] = [];
    try {
      for (const [system, games] of gamesBySystem) {
        const artwork = await this.exportArtwork(system, games, receipt);
        if (await this.writeGameList(system, artwork, backups)) {
          receipt.copied++;
        }
      }
    } catch (error) {
      if (receipt.copied || backups.length) {
        throw new Error(
          `Export stopped after ${receipt.copied} file(s) written. Backups: ${backups.join(', ') || 'none'}. ${String(error)}`
        );
      }
      throw error;
    }
    return {
      ...receipt,
      ...(backups.length ? { backups } : {})
    };
  }

  private collectGames() {
    const gamesBySystem = new Map<string, RetroPieGame[]>();
    const references = new Set<string>();
    const warnings: string[] = [];
    for (const entry of this.games) {
      const system = this.platforms.resolveSystem(entry.system);
      if (!system) {
        warnings.push(`Unmapped system: ${entry.system}`);
        continue;
      }
      if (!isFilenameSegment(entry.filename) || hasInvalidXmlChars(entry.filename)) {
        warnings.push(`Unsupported filename: ${entry.filename}`);
        continue;
      }
      const reference = path.posix.join(retroPiePaths.system(system), entry.filename);
      const key = portablePathKey(reference);
      if (references.has(key)) {
        warnings.push(`Filename collision: ${reference}`);
        continue;
      }
      references.add(key);
      const games = gamesBySystem.get(system) ?? [];
      games.push({ entry, image: null });
      gamesBySystem.set(system, games);
    }
    if (!references.size) {
      throw new Error(`No exportable ROMs. ${warnings.slice(0, 40).join('; ')}`.trim());
    }
    for (const system of gamesBySystem.keys()) {
      const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.gamelist);
      if (references.has(portablePathKey(target))) {
        throw new Error(`Duplicate export destination: ${target}`);
      }
    }
    return { gamesBySystem, warnings, skippedRoms: this.games.length - references.size };
  }

  private async exportArtwork(
    system: string,
    games: readonly RetroPieGame[],
    receipt: { copied: number; warnings: string[] }
  ): Promise<readonly RetroPieGame[]> {
    if (!this.options.includeArtwork) {
      return games;
    }
    const ids = new Set(games.map((game) => game.entry.metadata?.artworkId).filter(isImageId));
    const available = new Set<string>();
    for (const id of ids) {
      const image = await this.artwork.read(id).catch(() => null);
      if (image === null) {
        receipt.warnings.push(`Cached artwork unavailable: ${id}`);
        continue;
      }
      const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.artwork(id));
      const previous = await this.destination.readFile(target, this.artwork.maxImageBytes);
      if (previous === null) {
        await this.writer.createExclusive(await this.destination.ensureParentDirectory(target), image.body);
        receipt.copied++;
      } else if (!previous.equals(image.body)) {
        throw new Error(`Existing artwork differs from cached artwork: ${target}`);
      }
      available.add(id);
    }
    return games.map((game) => {
      const id = game.entry.metadata?.artworkId;
      return { ...game, image: id && available.has(id) ? id : null };
    });
  }

  private async writeGameList(
    system: string,
    games: readonly RetroPieGame[],
    backups: string[]
  ): Promise<boolean> {
    const relativeDestination = path.posix.join(retroPiePaths.system(system), retroPiePaths.gamelist);
    const previous = await this.destination.readFile(relativeDestination, MAX_XML_BYTES);
    const bytes = new RetroPieGameList(system).generateOrMerge(games, previous);
    if (bytes.length > MAX_XML_BYTES) {
      throw new Error('Generated file exceeds size limit.');
    }
    if (previous?.equals(bytes)) {
      return false;
    }
    const targetPath = await this.destination.ensureParentDirectory(relativeDestination);
    if (previous === null) {
      await this.writer.createExclusive(targetPath, bytes);
    } else {
      await this.writer.replaceWithBackup({
        targetPath,
        newContent: bytes,
        previousContent: previous,
        maxBytes: MAX_XML_BYTES,
        onBackup: (file) => backups.push(this.destination.relativePathOf(file))
      });
    }
    return true;
  }
}
