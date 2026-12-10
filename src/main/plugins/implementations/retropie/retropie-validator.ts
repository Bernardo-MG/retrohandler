import path from 'node:path';
import type { LibraryEntry } from '../../../../shared';
import type { ExportValidation } from '../../../../contracts/plugins/export';
import { isFilenameSegment, isPortableFilename } from '../../../components/filesystem/filename';
import { isImageId } from '../../../components/images';
import { hasInvalidXmlChars } from '../../../components/xml/xml-text';
import { portablePathKey } from '../../../components/filesystem/paths';
import type { ExportValidator, SystemExport } from '../../capabilities';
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
    const references = new Map<string, { systemId: string; entries: LibraryEntry[] }>();
    const warnings: string[] = [];
    for (const entry of entries) {
      const systemId = RetroPieValidator.resolveSystem(entry.systemId, selected, catalogue, configured);
      if (!systemId) {
        warnings.push(`Unmapped system: ${entry.systemId}`);
      } else {
        this.validateFolder(systemId);
        if (!isFilenameSegment(entry.filename) || hasInvalidXmlChars(entry.filename)) {
          warnings.push(`Unsupported filename: ${entry.filename}`);
        } else {
          const romPath = path.posix.join(retroPiePaths.system(systemId), entry.filename);
          const key = portablePathKey(romPath);
          const group = references.get(key) ?? { systemId, entries: [] };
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
      const target = path.posix.join(retroPiePaths.system(group.systemId), retroPiePaths.gamelist);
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

  public static resolveSystem(
    systemId: string,
    overrides: Readonly<Record<string, string>>,
    catalogue: SystemCatalogue = createDefaultSystemCatalogue(),
    mappings: Readonly<Partial<Record<string, string>>> = retroPieConfiguration.defaults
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
  public validateSystem({ systemId, entries, includeArtwork }: SystemExport): void {
    this.validateFolder(systemId);
    const { artworkDirectory } = retroPiePaths;
    if (
      includeArtwork &&
      entries.some((entry) => isImageId(entry.metadata?.artworkId)) &&
      entries.some((entry) => portablePathKey(entry.filename) === portablePathKey(artworkDirectory))
    ) {
      throw new Error(
        `Duplicate export destination: ${path.posix.join(retroPiePaths.system(systemId), artworkDirectory)}`
      );
    }
  }
}
