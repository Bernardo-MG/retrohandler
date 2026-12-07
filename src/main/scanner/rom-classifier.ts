import { lstat } from 'node:fs/promises';
import path from 'node:path';
import type { Rom } from '../../shared';
import { romId } from '../rom/rom-identity';
import { RomFormats } from '../rom/rom-formats';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../systems';
import { assertUnredirectedPath } from '../components/filesystem/paths';
import { titleFromName } from './naming';

export class RomClassifier {
  private readonly formats: RomFormats;

  constructor(private readonly catalogue: SystemCatalogue = createDefaultSystemCatalogue()) {
    this.formats = new RomFormats(() => catalogue);
  }

  public accepts(filename: string, tracks: ReadonlySet<string>): boolean {
    return this.formats.isScannableRom(path.extname(filename)) && !this.isReferencedTrack(filename, tracks);
  }

  public async classify(root: string, filename: string): Promise<Rom> {
    await assertUnredirectedPath(root, filename);
    const info = await lstat(filename);
    if (!info.isFile()) {
      throw new Error('Not a regular ROM file.');
    }
    const folder = path.dirname(filename);
    const basename = path.basename(filename);
    return {
      id: romId(root, folder, basename),
      name: titleFromName(basename),
      system: this.catalogue.systemForExtension(path.extname(basename))?.name ?? 'Needs identification',
      folder,
      filename: basename,
      bytes: info.size
    };
  }

  private isReferencedTrack(filename: string, tracks: ReadonlySet<string>): boolean {
    return (
      path.extname(filename).toLowerCase() === '.bin' && tracks.has(path.basename(filename).toLowerCase())
    );
  }
}
