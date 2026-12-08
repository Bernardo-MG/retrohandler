import path from 'node:path';
import type { ExportOptions, ExportReceipt, ExportValidation } from '../../../../contracts/plugins/export';
import type { LibraryEntry } from '../../../../shared';
import { FileWriter } from '../../../components/filesystem/file-writer';
import { isFilenameSegment } from '../../../components/filesystem/filename';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { portablePathKey } from '../../../components/filesystem/paths';
import type { FileDestination } from '../../../components/file-operations/file-destination';
import type { ImageCache } from '../../../components/images';
import { RetroPieGameList, type RetroPieGame } from './retropie-gamelist';
import { retroPiePaths } from './retropie-paths';
import { RetroPiePlatformResolver } from './retropie-platform-resolver';
import type { Exporter, ExportPreparation } from '../../capabilities/exporter';
import type { ExportInputPreparer } from '../../export';
import { retroPieIdentity } from '../../identities';

const MAX_XML_BYTES = 32 * 1024 * 1024;
const MAX_PREPARED_SYSTEM_BYTES = 256 * 1024 * 1024;

type RomReferences = ReadonlyMap<string, { system: string; entries: LibraryEntry[] }>;
type PlannedFile = {
  path: string;
  content: Buffer;
  previous: Buffer | null;
  maxBytes: number;
};
type PreparedSystem = {
  gamelist: PlannedFile;
  artwork: readonly PlannedFile[];
};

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
        return () =>
          this.execute(destination, entries, gamesBySystem, includeArtwork, warnings, validation.skippedRoms);
      }
    };
  }

  private collectReferences(entries: readonly LibraryEntry[], platforms: RetroPiePlatformResolver) {
    const references = new Map<string, { system: string; entries: LibraryEntry[] }>();
    const warnings: string[] = [];
    for (const entry of entries) {
      const system = platforms.resolveSystem(entry.systemId);
      if (!system) {
        warnings.push(`Unmapped system: ${entry.systemId}`);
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

  private async prepareSystem(
    destination: FileDestination,
    system: string,
    games: readonly RetroPieGame[],
    includeArtwork: boolean,
    warnings: string[]
  ): Promise<PreparedSystem> {
    const prepared = includeArtwork
      ? await this.prepareArtwork(destination, system, games, warnings)
      : { games, artwork: [], bytes: 0 };
    const target = path.posix.join(retroPiePaths.system(system), retroPiePaths.gamelist);
    const previous = await destination.readFile(target, MAX_XML_BYTES);
    const content = new RetroPieGameList(system).generateOrMerge(prepared.games, previous);
    if (content.length > MAX_XML_BYTES) {
      throw new Error(`Generated file exceeds size limit: ${target}`);
    }
    const { file: gamelist } = await this.prepareFile(
      destination,
      { path: target, content, previous, maxBytes: MAX_XML_BYTES },
      prepared.bytes
    );
    return { gamelist, artwork: prepared.artwork };
  }

  private async prepareArtwork(
    destination: FileDestination,
    system: string,
    games: readonly RetroPieGame[],
    warnings: string[]
  ) {
    const artwork: PlannedFile[] = [];
    let bytes = 0;
    const ids = new Set(
      games.map((game) => game.entry.metadata?.artworkId).filter((id) => id !== null && id !== undefined)
    );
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
        const prepared = await this.prepareFile(
          destination,
          { path: target, content: image.body, previous, maxBytes },
          bytes
        );
        artwork.push(prepared.file);
        bytes = prepared.bytes;
        available.add(id);
      }
    }
    const withArtwork = games.map((game) => {
      const id = game.entry.metadata?.artworkId;
      return { ...game, image: id && available.has(id) ? id : null };
    });
    return { games: withArtwork, artwork, bytes };
  }

  private async prepareFile(destination: FileDestination, file: PlannedFile, usedBytes: number) {
    const { previous, content } = file;
    const unchanged = previous !== null && previous.equals(content);
    const bytes = usedBytes + (previous?.length ?? 0) + (unchanged ? 0 : content.length);
    if (bytes > MAX_PREPARED_SYSTEM_BYTES) {
      throw new Error(`Prepared system exceeds the 256 MiB memory limit: ${file.path}.`);
    }
    if (!unchanged) {
      await destination.validateWritable(file.path);
    }
    // Reuse the snapshot buffer for unchanged files; execution can then skip those writes.
    return { file: { ...file, content: unchanged ? previous : content }, bytes };
  }

  private async execute(
    destination: FileDestination,
    entries: readonly LibraryEntry[],
    gamesBySystem: ReadonlyMap<string, readonly RetroPieGame[]>,
    includeArtwork: boolean,
    warnings: readonly string[],
    skippedRoms: number
  ): Promise<ExportReceipt> {
    const receipt = { copied: 0, warnings: [...warnings], skippedRoms };
    const backups: string[] = [];
    let completedSystems = 0;
    for (const [system, games] of gamesBySystem) {
      try {
        const prepared = await this.prepareSystem(
          destination,
          system,
          games,
          includeArtwork,
          receipt.warnings
        );
        await this.input.validateDestination(destination, entries);
        await this.exportSystem(destination, prepared, receipt, backups);
        completedSystems++;
      } catch (error) {
        if (completedSystems || receipt.copied || backups.length) {
          throw new Error(
            `Export stopped after ${receipt.copied} file(s) written and ${completedSystems} system(s) completed. ` +
              `Failed system: ${system}. Backups: ${backups.join(', ') || 'none'}. ${String(error)}`,
            { cause: error }
          );
        }
        throw error;
      }
    }
    return { ...receipt, ...(backups.length ? { backups } : {}) };
  }

  private async exportSystem(
    destination: FileDestination,
    prepared: PreparedSystem,
    receipt: Pick<ExportReceipt, 'copied'>,
    backups: string[]
  ): Promise<void> {
    const files = [...prepared.artwork, prepared.gamelist];
    // Detect a stale output snapshot before writing any file in the system.
    for (const file of files) {
      const current = await destination.readFile(file.path, file.maxBytes);
      if (file.previous === null ? current !== null : !current?.equals(file.previous)) {
        throw new Error(`File changed before export: ${file.path}`);
      }
    }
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
  }
}
