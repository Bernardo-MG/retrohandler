import path from 'node:path';
import type { ExportOptions } from '../../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../../shared';
import { FileOperationPlanner } from '../../../components/file-operations/file-operation-planner';
import { inspectContainedFile } from '../../../components/filesystem/file-inspector';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import { isImageId, type ImageCache } from '../../../components/images';
import { PreparedExport, type ExportEntry } from '../../export/prepared-export';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import { retroPieIdentity } from '../../identities';
import { retroPiePaths } from './retropie-paths';
import type { RetroPiePlatformResolver } from './retropie-platform-resolver';

const MAX_XML_BYTES = 32 * 1024 * 1024;

/** Per-preview state. Separate previews never share collected files or operations. */
export class RetroPieExport {
  private readonly planner: FileOperationPlanner;
  private readonly entries = new Map<string, ExportEntry>();
  private readonly warnings: string[] = [];
  private readonly gamesBySystem = new Map<string, RetroPieGame[]>();

  private constructor(
    private readonly artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    private readonly destination: FileDestination,
    private readonly platforms: RetroPiePlatformResolver,
    private readonly options: ExportOptions,
    private readonly games: readonly LibraryEntry[]
  ) {
    this.planner = new FileOperationPlanner(destination);
  }

  public static prepare(
    artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    destination: FileDestination,
    platforms: RetroPiePlatformResolver,
    options: ExportOptions,
    games: readonly LibraryEntry[]
  ): Promise<PreparedExport> {
    return new RetroPieExport(artwork, destination, platforms, options, games).prepare();
  }

  private async prepare(): Promise<PreparedExport> {
    for (const entry of this.games) {
      await this.collectGame(entry);
    }
    // Artwork operations precede gamelists so new image references are published last.
    for (const [system, games] of this.gamesBySystem) {
      await this.planGameListWrite(system, games);
    }
    return PreparedExport.fromEntries(
      retroPieIdentity.id,
      this.options,
      this.destination,
      [...this.entries.values()],
      [...this.gamesBySystem.keys()].sort(),
      this.warnings,
      this.games.length
    );
  }

  private async collectGame(entry: LibraryEntry): Promise<void> {
    const rom = this.platforms.resolveRom(entry);
    if ('warning' in rom) {
      this.warnings.push(rom.warning);
      return;
    }
    if (!(await this.collectRomReference(entry, rom.relativeDestination))) {
      return;
    }
    const image = await this.collectArtwork(entry, rom.system);
    const games = this.gamesBySystem.get(rom.system) ?? [];
    games.push({ entry, filename: rom.filename, image });
    this.gamesBySystem.set(rom.system, games);
  }

  /** ROMs are references only: validate their sources, but never plan a copy. */
  private async collectRomReference(entry: LibraryEntry, relativeDestination: string): Promise<boolean> {
    const source = await inspectContainedFile(entry.source, entry.relativePath);
    if ('reason' in source) {
      const message = {
        'unsafe-path': 'Unsafe source',
        'unavailable-file': 'Unavailable or linked source',
        'outside-root': 'Source escapes root'
      }[source.reason];
      this.warnings.push(`${message}: ${entry.relativePath}`);
      return false;
    }
    if (!this.destination.supportsRelativePath(relativeDestination)) {
      this.warnings.push(`Unsupported destination path: ${relativeDestination}`);
      return false;
    }
    const destinationKey = this.destination.collisionKey(relativeDestination);
    if (this.entries.has(destinationKey)) {
      this.warnings.push(`Filename collision: ${relativeDestination}`);
      return false;
    }
    this.entries.set(destinationKey, {
      source: source.path,
      relativeDestination,
      size: source.size,
      kind: 'rom'
    });
    return true;
  }

  private async collectArtwork(entry: LibraryEntry, system: string): Promise<string | null> {
    const artworkId = entry.metadata?.artworkId;
    if (!this.options.includeArtwork || !isImageId(artworkId)) {
      return null;
    }
    const relativeDestination = path.posix.join(
      retroPiePaths.system(system),
      retroPiePaths.artwork(artworkId)
    );
    const destinationKey = this.destination.collisionKey(relativeDestination);
    const cached = await this.artwork.locate(artworkId);
    if (!cached) {
      this.warnings.push(`Cached artwork unavailable: ${artworkId}`);
      return null;
    }
    if (!this.entries.has(destinationKey)) {
      this.entries.set(
        destinationKey,
        await this.planArtworkCopy(relativeDestination, cached.path, cached.size)
      );
    }
    return artworkId;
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

  private async planGameListWrite(system: string, games: readonly RetroPieGame[]): Promise<void> {
    const relativeDestination = path.posix.join(retroPiePaths.system(system), retroPiePaths.gamelist);
    const key = this.destination.collisionKey(relativeDestination);
    if (this.entries.has(key)) {
      throw new Error(`Duplicate export destination: ${relativeDestination}`);
    }
    try {
      const gameList = new RetroPieGameList(system);
      const operation = await this.planner.planGeneratedFile({
        relativeDestination,
        maxBytes: MAX_XML_BYTES,
        generate: (previousContent) => gameList.generateOrMerge(games, previousContent)
      });
      this.entries.set(key, { kind: 'gamelist', operation });
    } catch (error) {
      this.entries.set(key, {
        kind: 'gamelist',
        source: '',
        relativeDestination,
        size: 0,
        conflict: String(error)
      });
    }
  }
}
