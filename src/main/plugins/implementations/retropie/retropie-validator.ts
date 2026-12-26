import path from 'node:path';
import type { ExportValidation } from '../../../../contracts/plugins/export';
import { isPortableFilename } from '../../../components/filesystem/filename';
import { isImageId } from '../../../../domain/model/image-identity';
import { portablePathKey } from '../../../components/filesystem/paths';
import type { ExportValidator, FolderExport } from '../../capabilities';
import { isRetroPieFolder, retroPieConfiguration } from './retropie-configuration';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../../../systems';
import { retroPiePaths } from './retropie-paths';
import { RetroPieReference } from './retropie-reference';
import type { RomExportEntry } from '../../capabilities';
import { RetroPieArtwork } from './retropie-artwork';
import { RetroPieFolderInventory } from './retropie-folder-inventory';

export class RetroPieValidator implements ExportValidator {

  constructor(
    private readonly systems: () => SystemCatalogue = createDefaultSystemCatalogue,
    private readonly mappings: () => Readonly<Partial<Record<string, string>>> = () =>
      retroPieConfiguration.defaults
  ) {}

  // Public methods

  public validate(entries: readonly RomExportEntry[], overrides: Readonly<Record<string, string>>) {
    for (const folder of Object.values(overrides)) {
      this.validateFolder(folder);
    }
    const catalogue = this.systems();
    const configured = { ...this.mappings() };
    const selected = { ...overrides };
    const references = new Map<string, { folder: string; entries: RomExportEntry[] }>();
    const warnings: string[] = [];
    const paths = new Map<RomExportEntry, RetroPieReference>();
    for (const entry of entries) {
      const folder = this.resolveFolder(entry.systemId, selected, catalogue, configured);
      if (!folder) {
        warnings.push(`Unmapped system: ${entry.systemId}`);
      } else {
        this.validateFolder(folder);
        let reference: RetroPieReference | undefined;
        try {
          reference = new RetroPieReference(entry);
        } catch (error) {
          warnings.push(error instanceof Error ? error.message : String(error));
        }
        if (reference) {
          paths.set(entry, reference);
          const romPath = path.posix.join(retroPiePaths.folder(folder), reference.name);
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
          candidates: group.entries.map((entry) => {
            const reference = paths.get(entry)!;
            return { id: entry.id, source: reference.source, path: reference.localPath };
          })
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

  /** Check physical companion paths and reserved outputs after collision resolution. */
  public validateFolderExport({ folder, entries, includeArtwork }: FolderExport): void {
    this.validateFolder(folder);
    const hasArtwork =
      includeArtwork &&
      entries.some((entry) => {
        const artwork = new RetroPieArtwork(entry);
        return artwork.imageCandidates.some(isImageId) || isImageId(artwork.marquee);
      });
    const inventory = new RetroPieFolderInventory(folder, hasArtwork);
    inventory.validate(entries.map((entry) => new RetroPieReference(entry)));
  }

  // Private methods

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

}
