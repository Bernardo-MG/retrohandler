import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import type { ExportValidation } from '../../../../contracts/plugins/export';
import { isFilenameSegment, isPortableFilename } from '../../../components/filesystem/filename';
import { isImageId } from '../../../components/images';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { portablePathKey } from '../../../components/filesystem/paths';
import type { ExportValidator, FolderExport } from '../../capabilities';
import { isRetroPieFolder, retroPieConfiguration } from './retropie-configuration';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import { retroPiePaths } from './retropie-paths';

export class RetroPieValidator implements ExportValidator {
  constructor(
    private readonly systems: () => SystemCatalogue = createDefaultSystemCatalogue,
    private readonly mappings: () => Readonly<Partial<Record<string, string>>> = () =>
      retroPieConfiguration.defaults
  ) {}

  public validate(entries: readonly LibraryEntry[], overrides: Readonly<Record<string, string>>) {
    for (const folder of Object.values(overrides)) {
      this.validateFolder(folder);
    }
    const catalogue = this.systems();
    const configured = { ...this.mappings() };
    const selected = { ...overrides };
    const references = new Map<string, { folder: string; entries: LibraryEntry[] }>();
    const warnings: string[] = [];
    for (const entry of entries) {
      const folder = this.resolveFolder(entry.systemId, selected, catalogue, configured);
      if (!folder) {
        warnings.push(`Unmapped system: ${entry.systemId}`);
      } else {
        this.validateFolder(folder);
        if (!isFilenameSegment(entry.filename) || hasInvalidXmlChars(entry.filename)) {
          warnings.push(`Unsupported filename: ${entry.filename}`);
        } else {
          const romPath = path.posix.join(retroPiePaths.folder(folder), entry.filename);
          const key = portablePathKey(romPath);
          const group = references.get(key) ?? { folder, entries: [] };
          group.entries.push(entry);
          references.set(key, group);
        }
      }
    }
    if (!references.size) {
      throw new Error(`No exportable ROMs. ${warnings.slice(0, 40).join('; ')}`.trim());
    }

    const collisions: ExportValidation['collisions'] = [];
    for (const [romPath, group] of references) {
      const target = path.posix.join(retroPiePaths.folder(group.folder), retroPiePaths.gamelist);
      if (romPath === portablePathKey(target)) {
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

  private resolveFolder(
    systemId: string,
    overrides: Readonly<Record<string, string>>,
    catalogue: SystemCatalogue,
    mappings: Readonly<Partial<Record<string, string>>>
  ): string | undefined {
    if (Object.hasOwn(overrides, systemId)) {
      return overrides[systemId];
    }
    return catalogue.get(systemId) && Object.hasOwn(mappings, systemId) ? mappings[systemId] : undefined;
  }

  private validateFolder(folder: string): void {
    if (!isRetroPieFolder(folder) || !isPortableFilename(folder)) {
      throw new Error(`Invalid export destination path: ${folder}`);
    }
  }

  /** Reserve the artwork directory before execution, without reading the cache. */
  public validateFolderExport({ folder, entries, includeArtwork }: FolderExport): void {
    this.validateFolder(folder);
    const { artworkDirectory } = retroPiePaths;
    if (
      includeArtwork &&
      entries.some((entry) => isImageId(entry.metadata?.artworkId)) &&
      entries.some((entry) => portablePathKey(entry.filename) === portablePathKey(artworkDirectory))
    ) {
      throw new Error(
        `Duplicate export destination: ${path.posix.join(retroPiePaths.folder(folder), artworkDirectory)}`
      );
    }
  }
}
