import path from 'node:path';
import type { ExportOptions } from '../../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../../shared';
import { FileOperationPlanner } from '../../../components/file-operations/file-operation-planner';
import { childOf } from '../../../utils/paths';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import { isImageId, type ImageCache } from '../../../components/images';
import { PreparedExport, type ExportEntry } from '../../export/prepared-export';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import { retroPiePaths } from './retropie-paths';
import type { RetroPiePlatformResolver } from './retropie-platform-resolver';

const MAX_XML_BYTES = 32 * 1024 * 1024;

/** Prepare configuration from catalogue entries; ROMs are references only. */
export class RetroPieExport {
  private readonly planner: FileOperationPlanner;

  constructor(
    private readonly artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    private readonly destination: FileDestination,
    private readonly platforms: RetroPiePlatformResolver,
    private readonly options: ExportOptions,
    private readonly games: readonly LibraryEntry[]
  ) {
    this.planner = new FileOperationPlanner(destination);
  }

  public async prepare(): Promise<PreparedExport> {
    const { gamesBySystem, references, warnings } = this.collectGames();
    const artwork: ExportEntry[] = [];
    const gamelists: ExportEntry[] = [];
    for (const [system, games] of gamesBySystem) {
      const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.gamelist);
      if (references.has(this.destination.collisionKey(target))) {
        throw new Error(`Duplicate export destination: ${target}`);
      }
      const planned = await this.planArtwork(system, games);
      for (const entry of planned.entries) {
        artwork.push(entry);
      }
      for (const warning of planned.warnings) {
        warnings.push(warning);
      }
      gamelists.push(await this.planGameListWrite(system, planned.games, target));
    }
    // Artwork operations precede gamelists so new image references are published last.
    return PreparedExport.fromEntries(
      this.destination,
      [...references.values(), ...artwork, ...gamelists],
      [...gamesBySystem.keys()].sort(),
      warnings,
      this.games.length
    );
  }

  private collectGames() {
    const gamesBySystem = new Map<string, RetroPieGame[]>();
    const references = new Map<string, ExportEntry>();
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
      references.set(key, {
        source,
        relativeDestination: rom.relativeDestination,
        size: entry.bytes,
        kind: 'rom'
      });
      const games = gamesBySystem.get(rom.system) ?? [];
      games.push({ entry, filename: rom.filename, image: null });
      gamesBySystem.set(rom.system, games);
    }
    return { gamesBySystem, references, warnings };
  }

  private async planArtwork(system: string, games: readonly RetroPieGame[]) {
    const entries = new Map<string, ExportEntry>();
    const warnings: string[] = [];
    const gamesWithArtwork: RetroPieGame[] = [];
    for (const game of games) {
      const artworkId = game.entry.metadata?.artworkId;
      if (!this.options.includeArtwork || !isImageId(artworkId)) {
        gamesWithArtwork.push(game);
        continue;
      }
      if (!entries.has(artworkId)) {
        const cached = await this.artwork.locate(artworkId);
        if (!cached) {
          warnings.push(`Cached artwork unavailable: ${artworkId}`);
          gamesWithArtwork.push(game);
          continue;
        }
        const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.artwork(artworkId));
        entries.set(artworkId, await this.planArtworkCopy(target, cached.path, cached.size));
      }
      gamesWithArtwork.push({ ...game, image: artworkId });
    }
    return { games: gamesWithArtwork, entries: [...entries.values()], warnings };
  }

  private async planArtworkCopy(relativeDestination: string, source: string, size: number): Promise<ExportEntry> {
    try {
      const operation = await this.planner.planFileCopy({
        relativeDestination,
        sourcePath: source,
        expectedSize: size,
        maxBytes: this.artwork.maxImageBytes,
        fileLabel: 'artwork'
      });
      return { kind: 'artwork', operation };
    } catch (error) {
      return { kind: 'artwork', source, relativeDestination, size, conflict: String(error) };
    }
  }

  private async planGameListWrite(
    system: string,
    games: readonly RetroPieGame[],
    relativeDestination: string
  ): Promise<ExportEntry> {
    try {
      const gameList = new RetroPieGameList(system);
      const operation = await this.planner.planGeneratedFile({
        relativeDestination,
        maxBytes: MAX_XML_BYTES,
        generate: (previousContent) => gameList.generateOrMerge(games, previousContent)
      });
      return { kind: 'gamelist', operation };
    } catch (error) {
      return { kind: 'gamelist', source: '', relativeDestination, size: 0, conflict: String(error) };
    }
  }
}
