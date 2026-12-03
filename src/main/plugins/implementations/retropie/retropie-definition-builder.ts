import type { LibraryEntry } from '../../../../shared';
import { FileOperationPlanner } from '../../../components/file-operations/file-operation-planner';
import { FileInspector } from '../../../components/filesystem/file-inspector';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import { isImageId, type ImageCache } from '../../../components/images';
import type { ExportTargetOptions } from '../../capabilities/exporter';
import type { ExportDefinition, ExportDefinitionEntry } from '../../capabilities/export-definition';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import type { RetroPieLayout } from './retropie-layout';

const MAX_XML_BYTES = 32 * 1024 * 1024;

/** Per-preview state. Separate previews never share collected files or operations. */
export class RetroPieDefinitionBuilder {
  private readonly planner: FileOperationPlanner;
  private readonly destination: FileDestination;
  private readonly includeArtwork: boolean;
  private readonly entries: ExportDefinitionEntry[] = [];
  private readonly warnings: string[] = [];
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
  ): Promise<ExportDefinition> {
    return new RetroPieDefinitionBuilder(artwork, options, layout).build(entries);
  }

  private async build(entries: readonly LibraryEntry[]): Promise<ExportDefinition> {
    for (const entry of entries) {
      await this.collectGame(entry);
    }
    // Artwork operations precede gamelists so new image references are published last.
    await this.planGameListWrites();
    return {
      entries: this.entries,
      systems: [...this.gamesBySystem.keys()].sort(),
      warnings: this.warnings,
      skippedRoms: entries.length - this.entries.filter((entry) => entry.kind === 'rom').length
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
    this.entries.push({ source: source.path, relativeDestination, size: source.size, kind: 'rom' });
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
      this.seenDestinations.add(destinationKey);
      await this.planArtworkCopy(relativeDestination, cached.path, cached.size);
    }
    return artworkId;
  }

  private async planArtworkCopy(relativeDestination: string, source: string, size: number): Promise<void> {
    try {
      const operation = await this.planner.planFileCopy({
        relativeDestination,
        sourcePath: source,
        expectedSize: size,
        maxBytes: this.artwork.maxImageBytes,
        fileLabel: 'artwork'
      });
      this.entries.push({ kind: 'artwork', operation });
    } catch (error) {
      this.entries.push({ kind: 'artwork', source, relativeDestination, size, conflict: String(error) });
    }
  }

  private async planGameListWrites(): Promise<void> {
    for (const [system, games] of this.gamesBySystem) {
      await this.planGameListWrite(system, games);
    }
  }

  private async planGameListWrite(system: string, games: readonly RetroPieGame[]): Promise<void> {
    const relativeDestination = this.layout.gameListDestination(system);
    try {
      const gameList = new RetroPieGameList(this.layout, system);
      const operation = await this.planner.planGeneratedFile({
        relativeDestination,
        maxBytes: MAX_XML_BYTES,
        generate: (previousContent) => gameList.generateOrMerge(games, previousContent)
      });
      this.entries.push({ kind: 'gamelist', operation });
    } catch (error) {
      this.entries.push({ kind: 'gamelist', source: '', relativeDestination, size: 0, conflict: String(error) });
    }
  }
}
