import { portablePathKey } from '../../../components/filesystem/paths';
import { retroPiePaths } from './retropie-paths';
import type { RetroPieReference } from './retropie-reference';

interface Reservation {
  path: string;
  kind: 'file' | 'directory';
}

/** A destination namespace shared by all selected releases and generated files. */
export class RetroPieFolderInventory {

  private readonly paths = new Map<string, Reservation>();
  private readonly exclusiveDirectories = new Map<string, RetroPieReference | null>();

  constructor(
    private readonly folder: string,
    artwork: boolean
  ) {
    this.reserve(retroPiePaths.gamelist, 'file');
    if (artwork) {
      this.reserve(retroPiePaths.artworkDirectory, 'directory');
      this.exclusiveDirectories.set(portablePathKey(retroPiePaths.artworkDirectory), null);
    }
  }

  // Public methods

  public validate(references: readonly RetroPieReference[]): void {
    for (const reference of references) {
      if (reference.kind === 'folder') {
        const key = portablePathKey(reference.name);
        if (this.exclusiveDirectories.has(key)) {
          this.conflict(reference.name);
        }
        this.reserve(reference.name, 'directory');
        this.exclusiveDirectories.set(key, reference);
      }
    }
    for (const reference of references) {
      for (const file of reference.files) {
        const segments = file.split('/');
        for (let index = 1; index <= segments.length; index++) {
          const name = segments.slice(0, index).join('/');
          const key = portablePathKey(name);
          if (this.exclusiveDirectories.has(key) && this.exclusiveDirectories.get(key) !== reference) {
            this.conflict(name);
          }
          this.reserve(name, index === segments.length ? 'file' : 'directory');
        }
      }
    }
  }

  // Private methods

  private conflict(name: string): never {
    throw new Error(`Duplicate export destination: ${retroPiePaths.folder(this.folder)}/${name}`);
  }

  private reserve(name: string, kind: Reservation['kind']): void {
    const key = portablePathKey(name);
    const existing = this.paths.get(key);
    if (existing && (existing.path !== name || existing.kind !== kind || kind === 'file')) {
      this.conflict(name);
    }
    this.paths.set(key, { path: name, kind });
  }

}
