import path from 'node:path';
import type { ExportOptions, ExportReceipt, ExportValidation } from '../../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../../shared';
import { FileWriter } from '../../../components/filesystem/file-writer';
import { isFilenameSegment, isPortableFilename } from '../../../components/filesystem/filename';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { portablePathKey } from '../../../components/filesystem/paths';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import { isImageId, type ImageCache } from '../../../components/images';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import { retroPiePaths } from './retropie-paths';
import { RetroPiePlatformResolver } from './retropie-platform-resolver';
import type { Exporter, ExportPreparation } from '../../capabilities/exporter';
import type { ExportInputPreparer } from '../../export';
import { retroPieIdentity } from '../../identities';

const MAX_XML_BYTES = 32 * 1024 * 1024;
const MAX_PREPARED_BYTES = 256 * 1024 * 1024;

type RomReferences = ReadonlyMap<string, { system: string; entries: LibraryEntry[] }>;
type PlannedFile = {
  path: string;
  content: Buffer;
  previous: Buffer | null;
  maxBytes: number;
};
type FilePlan = { files: PlannedFile[]; bytes: number };

type PlatformResolverFactory = (overrides: Readonly<Record<string, string>>) => RetroPiePlatformResolver;

/** Export configuration from catalogue entries; ROMs are references only. */
export class RetroPieExporter implements Exporter {
  public readonly id = retroPieIdentity.id;
  public readonly name = retroPieIdentity.name;

  private readonly writer = new FileWriter('retrohandler');

  constructor(
    private readonly input: ExportInputPreparer,
    private readonly artwork: Pick<ImageCache, 'read' | 'maxImageBytes'>,
    private readonly createPlatformResolver: PlatformResolverFactory = (overrides) =>
      new RetroPiePlatformResolver(overrides)
  ) {}

  public async prepare(options: ExportOptions): Promise<ExportPreparation> {
    const { entries, destination } = await this.input.prepare(options);
    const platforms = this.createPlatformResolver(options.overrides);
    const { references, validation } = this.collectReferences(entries, platforms);
    const { includeArtwork } = options;
    return {
      validation,
      resolve: async (selections) => {
        const { gamesBySystem, warnings } = this.selectGames(references, validation, selections);
        const files = await this.prepareFiles(destination, gamesBySystem, includeArtwork, warnings);
        return () => this.execute(destination, files, warnings, validation.skippedRoms);
      }
    };
  }

  private collectReferences(entries: readonly LibraryEntry[], platforms: RetroPiePlatformResolver) {
    const references = new Map<string, { system: string; entries: LibraryEntry[] }>();
    const warnings: string[] = [];
    for (const entry of entries) {
      const system = platforms.resolveSystem(entry.system);
      if (!system) {
        warnings.push(`Unmapped system: ${entry.system}`);
      } else if (!isPortableFilename(system)) {
        throw new Error(`Invalid export destination path: ${system}`);
      } else if (!isFilenameSegment(entry.filename) || hasInvalidXmlChars(entry.filename)) {
        warnings.push(`Unsupported filename: ${entry.filename}`);
      } else {
        const romPath = path.posix.join(retroPiePaths.system(system), entry.filename);
        const key = portablePathKey(romPath);
        const group = references.get(key) ?? { system, entries: [] };
        group.entries.push(entry);
        references.set(key, group);
      }
    }
    if (!references.size) {
      throw new Error(`No exportable ROMs. ${warnings.slice(0, 40).join('; ')}`.trim());
    }

    const collisions: ExportValidation['collisions'] = [];
    for (const [romPath, group] of references) {
      const target = path.posix.join(retroPiePaths.system(group.system), retroPiePaths.gamelist);
      if (references.has(portablePathKey(target))) {
        throw new Error(`Duplicate export destination: ${target}`);
      }
      if (group.entries.length > 1) {
        collisions.push({
          path: romPath,
          candidates: group.entries.map((entry) => ({
            id: entry.id,
            source: entry.source,
            path: path.join(entry.folder, entry.filename)
          }))
        });
      }
    }
    const validation: ExportValidation = {
      exportableRoms: references.size,
      skippedRoms: entries.length - references.size,
      warnings,
      collisions
    };
    return { references, validation };
  }

  private selectGames(
    references: RomReferences,
    validation: ExportValidation,
    selections: Readonly<Record<string, string>>
  ) {
    const collisionPaths = new Set(validation.collisions.map((collision) => collision.path));
    if (Object.keys(selections).some((key) => !collisionPaths.has(key))) {
      throw new Error('Invalid export filename collision selection.');
    }
    const gamesBySystem = new Map<string, RetroPieGame[]>();
    const warnings = [...validation.warnings];
    for (const [romPath, group] of references) {
      let selected = group.entries[0];
      if (group.entries.length > 1) {
        if (!Object.hasOwn(selections, romPath)) {
          throw new Error('Resolve all filename collisions before exporting.');
        }
        const choice = group.entries.find((entry) => entry.id === selections[romPath]);
        if (!choice) {
          throw new Error(`Invalid ROM selection for filename collision: ${romPath}`);
        }
        selected = choice;
        warnings.push(`Filename collision: ${romPath} (${group.entries.length - 1} ROMs skipped)`);
      }
      const games = gamesBySystem.get(group.system) ?? [];
      games.push({ entry: selected, image: null });
      gamesBySystem.set(group.system, games);
    }
    return { gamesBySystem, warnings };
  }

  private async prepareFiles(
    destination: FileDestination,
    gamesBySystem: ReadonlyMap<string, readonly RetroPieGame[]>,
    includeArtwork: boolean,
    warnings: string[]
  ): Promise<readonly PlannedFile[]> {
    const plan: FilePlan = { files: [], bytes: 0 };
    for (const [system, games] of gamesBySystem) {
      const withArtwork = includeArtwork
        ? await this.prepareArtwork(destination, system, games, warnings, plan)
        : games;
      const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.gamelist);
      const previous = await destination.readFile(target, MAX_XML_BYTES);
      const content = new RetroPieGameList(system).generateOrMerge(withArtwork, previous);
      await this.addFile(destination, plan, { path: target, content, previous, maxBytes: MAX_XML_BYTES });
    }
    return plan.files;
  }

  private async prepareArtwork(
    destination: FileDestination,
    system: string,
    games: readonly RetroPieGame[],
    warnings: string[],
    plan: FilePlan
  ): Promise<readonly RetroPieGame[]> {
    const ids = new Set(games.map((game) => game.entry.metadata?.artworkId).filter(isImageId));
    const available = new Set<string>();
    const romNames = new Set(games.map(({ entry }) => portablePathKey(entry.filename)));
    for (const id of ids) {
      const image = await this.artwork.read(id).catch(() => null);
      if (image === null) {
        warnings.push(`Cached artwork unavailable: ${id}`);
      } else {
        const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.artwork(id));
        const imageDirectory = path.posix.dirname(retroPiePaths.artwork(id));
        if (romNames.has(portablePathKey(imageDirectory))) {
          throw new Error(`Duplicate export destination: ${path.posix.dirname(target)}`);
        }
        const maxBytes = this.artwork.maxImageBytes;
        const previous = await destination.readFile(target, maxBytes);
        if (previous !== null && !previous.equals(image.body)) {
          throw new Error(`Existing artwork differs from cached artwork: ${target}`);
        }
        await this.addFile(destination, plan, { path: target, content: image.body, previous, maxBytes });
        available.add(id);
      }
    }
    return games.map((game) => {
      const id = game.entry.metadata?.artworkId;
      return { ...game, image: id && available.has(id) ? id : null };
    });
  }

  private async addFile(destination: FileDestination, plan: FilePlan, file: PlannedFile): Promise<void> {
    const { previous, content } = file;
    if (content.length > file.maxBytes) {
      throw new Error(`Generated file exceeds size limit: ${file.path}`);
    }
    const unchanged = previous !== null && previous.equals(content);
    const bytes = plan.bytes + (previous?.length ?? 0) + (unchanged ? 0 : content.length);
    if (bytes > MAX_PREPARED_BYTES) {
      throw new Error('Prepared export exceeds the 256 MiB memory limit. Export smaller collections.');
    }
    if (!unchanged) {
      await destination.validateWritable(file.path);
    }
    // Reuse the snapshot buffer for unchanged files; execution can then skip those writes.
    plan.files.push({ ...file, content: unchanged ? previous : content });
    plan.bytes = bytes;
  }

  private async execute(
    destination: FileDestination,
    files: readonly PlannedFile[],
    warnings: string[],
    skippedRoms: number
  ): Promise<ExportReceipt> {
    // These are filesystem safety checks, not a second validation of the ROM list.
    // Detect a stale output snapshot before writing any file.
    for (const file of files) {
      const current = await destination.readFile(file.path, file.maxBytes);
      if (file.previous === null ? current !== null : !current?.equals(file.previous)) {
        throw new Error(`File changed before export: ${file.path}`);
      }
    }
    const receipt = { copied: 0, warnings, skippedRoms };
    const backups: string[] = [];
    try {
      for (const file of files) {
        if (file.content !== file.previous) {
          const targetPath = await destination.ensureParentDirectory(file.path);
          if (file.previous === null) {
            await this.writer.createExclusive(targetPath, file.content);
          } else {
            await this.writer.replaceWithBackup({
              targetPath,
              newContent: file.content,
              previousContent: file.previous,
              maxBytes: file.maxBytes,
              onBackup: (backup) => backups.push(destination.relativePathOf(backup))
            });
          }
          receipt.copied++;
        }
      }
    } catch (error) {
      if (receipt.copied || backups.length) {
        throw new Error(
          `Export stopped after ${receipt.copied} file(s) written. Backups: ${backups.join(', ') || 'none'}. ${String(error)}`,
          { cause: error }
        );
      }
      throw error;
    }
    return { ...receipt, ...(backups.length ? { backups } : {}) };
  }
}
