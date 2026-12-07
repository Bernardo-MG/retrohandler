import path from 'node:path';
import type { ExportOptions, ExportReceipt } from '../../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../../shared';
import { FileWriter } from '../../../components/filesystem/file-writer';
import { childOf } from '../../../utils/paths';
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
    const { gamesBySystem, references, warnings } = this.collectGames();
    if (!references.size) {
      throw new Error(`No exportable ROMs. ${warnings.slice(0, 40).join('; ')}`.trim());
    }
    for (const system of gamesBySystem.keys()) {
      const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.gamelist);
      if (references.has(this.destination.collisionKey(target))) {
        throw new Error(`Duplicate export destination: ${target}`);
      }
    }
    let copied = 0;
    const backups: string[] = [];
    try {
      for (const [system, games] of gamesBySystem) {
        const artwork = await this.exportArtwork(system, games, warnings, () => copied++);
        if (await this.writeGameList(system, artwork, backups)) {
          copied++;
        }
      }
    } catch (error) {
      if (copied || backups.length) {
        throw new Error(
          `Export stopped after ${copied} file(s) written. Backups: ${backups.join(', ') || 'none'}. ${String(error)}`
        );
      }
      throw error;
    }
    return {
      copied,
      ...(backups.length ? { backups } : {}),
      warnings,
      skippedRoms: this.games.length - references.size
    };
  }

  private collectGames() {
    const gamesBySystem = new Map<string, RetroPieGame[]>();
    const references = new Set<string>();
    const warnings: string[] = [];
    for (const entry of this.games) {
      const rom = this.platforms.resolveRom(entry);
      if ('warning' in rom) {
        warnings.push(rom.warning);
        continue;
      }
      const source = path.resolve(entry.source, entry.relativePath);
      if (!childOf(entry.source, source)) {
        warnings.push(`Unsafe source: ${entry.relativePath}`);
        continue;
      }
      if (!this.destination.supportsRelativePath(rom.relativeDestination)) {
        warnings.push(`Unsupported destination path: ${rom.relativeDestination}`);
        continue;
      }
      const key = this.destination.collisionKey(rom.relativeDestination);
      if (references.has(key)) {
        warnings.push(`Filename collision: ${rom.relativeDestination}`);
        continue;
      }
      references.add(key);
      const games = gamesBySystem.get(rom.system) ?? [];
      games.push({ entry, filename: rom.filename, image: null });
      gamesBySystem.set(rom.system, games);
    }
    return { gamesBySystem, references, warnings };
  }

  private async exportArtwork(
    system: string,
    games: readonly RetroPieGame[],
    warnings: string[],
    onWrite: () => void
  ): Promise<RetroPieGame[]> {
    const images = new Map<string, boolean>();
    const result: RetroPieGame[] = [];
    for (const game of games) {
      const id = game.entry.metadata?.artworkId;
      if (!this.options.includeArtwork || !isImageId(id)) {
        result.push(game);
        continue;
      }
      if (!images.has(id)) {
        const image = await this.artwork.read(id).catch(() => null);
        if (image === null) {
          warnings.push(`Cached artwork unavailable: ${id}`);
          images.set(id, false);
        } else {
          const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.artwork(id));
          const previous = await this.destination.readFile(target, this.artwork.maxImageBytes);
          if (previous === null) {
            await this.writer.createExclusive(await this.destination.ensureParentDirectory(target), image.body);
            onWrite();
          } else if (!previous.equals(image.body)) {
            throw new Error(`Existing artwork differs from cached artwork: ${target}`);
          }
          images.set(id, true);
        }
      }
      result.push({ ...game, image: images.get(id) ? id : null });
    }
    return result;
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
        approvedContent: previous,
        maxBytes: MAX_XML_BYTES,
        onBackup: (file) => backups.push(this.destination.relativePathOf(file))
      });
    }
    return true;
  }
}
