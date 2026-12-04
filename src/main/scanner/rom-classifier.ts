import { lstat } from 'node:fs/promises';
import path from 'node:path';
import type { Rom } from '../../shared';
import { sha256 } from '../utils/hashing';
import { inferPlatform } from './platforms';
import { RomFormats } from '../rom/rom-formats';
import { createDefaultSystemCatalogue, SystemResolver, type SystemCatalogue } from '../systems';
import { assertUnredirectedPath } from '../components/filesystem/paths';
import { titleFromName } from './naming';

export class RomClassifier {
  private readonly formats: RomFormats;
  private readonly resolver: SystemResolver;

  constructor(catalogue: SystemCatalogue = createDefaultSystemCatalogue()) {
    this.formats = new RomFormats(() => catalogue);
    this.resolver = new SystemResolver(catalogue);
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
    const relativePath = path.relative(root, filename);
    return {
      id: sha256(Buffer.from(relativePath)).slice(0, 16),
      name: titleFromName(path.basename(filename)),
      system: inferPlatform(relativePath, this.resolver),
      relativePath,
      extension: path.extname(filename).toLowerCase(),
      bytes: info.size
    };
  }

  private isReferencedTrack(filename: string, tracks: ReadonlySet<string>): boolean {
    return (
      path.extname(filename).toLowerCase() === '.bin' && tracks.has(path.basename(filename).toLowerCase())
    );
  }
}
