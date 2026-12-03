import type { LibraryEntry } from '../../../../shared';
import type { ExportFile } from '../../../../contracts/plugins/export';
import type { FileOperation } from '../../../components/file-operations/file-operation';
import { FileOperationPlanner } from '../../../components/file-operations/file-operation-planner';
import { FileInspector } from '../../../components/filesystem/file-inspector';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import { isImageId, type ImageCache } from '../../../components/images';
import type { ExportTargetOptions } from '../../capabilities/exporter';
import type { ExportDraft } from '../../capabilities/export-draft';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import type { RetroPieLayout } from './retropie-layout';

const MAX_XML_BYTES = 32 * 1024 * 1024;

/** Per-preview state. Separate previews never share collected files or operations. */
export class RetroPieDraftBuilder {
  private readonly planner: FileOperationPlanner;
  private readonly destination: FileDestination;
  private readonly includeArtwork: boolean;
  private readonly files: ExportFile[] = [];
  private readonly warnings: string[] = [];
  private readonly conflicts: string[] = [];
  private readonly operations: FileOperation[] = [];
  private readonly seenDestinations = new Set<string>();
  private readonly gamesBySystem = new Map<string, RetroPieGame[]>();

  private constructor(
    private readonly artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    options: ExportTargetOptions,
    private readonly layout: RetroPieLayout
  ) {
    this.destination = options.destination;
    this.planner = new FileOperationPlanner(this.destination);
    this.includeArtwork = options.includeArtwork;
  }

  public static build(
    artwork: Pick<ImageCache, 'locate' | 'maxImageBytes'>,
    options: ExportTargetOptions,
    layout: RetroPieLayout,
    entries: readonly LibraryEntry[]
  ): Promise<ExportDraft> {
    return new RetroPieDraftBuilder(artwork, options, layout).build(entries);
  }

  private async build(entries: readonly LibraryEntry[]): Promise<ExportDraft> {
    for (const entry of entries) {
      await this.collectGame(entry);
    }
    // Artwork operations precede gamelists so new image references are published last.
    await this.planArtworkCopies();
    const artworkBytes = this.operations.reduce(
      (total, operation) => total + (operation.action === 'create' ? operation.size : 0),
      0
    );
    await this.planGameListWrites();
    return {
      plan: {
        files: this.files,
        systems: [...this.gamesBySystem.keys()].sort(),
        warnings: this.warnings,
        conflicts: this.conflicts,
        bytes: artworkBytes,
        skippedRoms: entries.length - this.files.filter((file) => file.kind === 'rom').length
      },
      operations: this.operations
    };
  }

  private async collectGame(entry: LibraryEntry): Promise<void> {
    const rom = this.layout.resolveRomDestination(entry);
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
    const source = await FileInspector.inspectContainedFile(entry.source, entry.relativePath);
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
    if (this.seenDestinations.has(destinationKey)) {
      this.warnings.push(`Filename collision: ${relativeDestination}`);
      return false;
    }
    this.seenDestinations.add(destinationKey);
    this.files.push({ source: source.path, relativeDestination, size: source.size, kind: 'rom' });
    return true;
  }

  private async collectArtwork(entry: LibraryEntry, system: string): Promise<string | null> {
    const artworkId = entry.metadata?.artworkId;
    if (!this.includeArtwork || !isImageId(artworkId)) {
      return null;
    }
    const relativeDestination = this.layout.artworkDestination(system, artworkId);
    const destinationKey = this.destination.collisionKey(relativeDestination);
    const cached = await this.artwork.locate(artworkId);
    if (!cached) {
      this.warnings.push(`Cached artwork unavailable: ${artworkId}`);
      return null;
    }
    if (!this.seenDestinations.has(destinationKey)) {
      this.files.push({ source: cached.path, relativeDestination, size: cached.size, kind: 'artwork' });
      this.seenDestinations.add(destinationKey);
    }
    return artworkId;
  }

  private async planArtworkCopies(): Promise<void> {
    // Existing artwork can be reused only when it is byte-identical.
    for (const file of this.files) {
      if (file.kind !== 'artwork') {
        continue;
      }
      await this.planArtworkCopy(file);
    }
  }

  private async planArtworkCopy(file: ExportFile): Promise<void> {
    try {
      const operation = await this.planner.planFileCopy({
        relativeDestination: file.relativeDestination,
        sourcePath: file.source,
        expectedSize: file.size,
        maxBytes: this.artwork.maxImageBytes,
        fileLabel: 'artwork'
      });
      this.operations.push(operation);
    } catch (error) {
      this.conflicts.push(`${file.relativeDestination}: ${String(error)}`);
    }
  }

  private async planGameListWrites(): Promise<void> {
    for (const [system, games] of this.gamesBySystem) {
      await this.planGameListWrite(system, games);
    }
  }

  private async planGameListWrite(system: string, games: readonly RetroPieGame[]): Promise<void> {
    const relativeDestination = this.layout.gameListDestination(system);
    this.files.push({ source: '', relativeDestination, size: 0, kind: 'gamelist' });
    try {
      const gameList = new RetroPieGameList(this.layout, system);
      this.operations.push(
        await this.planner.planGeneratedFile({
          relativeDestination,
          maxBytes: MAX_XML_BYTES,
          generate: (previousContent) => gameList.generateOrMerge(games, previousContent)
        })
      );
    } catch (error) {
      this.conflicts.push(`${relativeDestination}: ${String(error)}`);
    }
  }
}
