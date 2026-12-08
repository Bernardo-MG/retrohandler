import { lstat } from 'node:fs/promises';
import path from 'node:path';
import type { Rom, SystemDefinition } from '../../shared';
import { romId } from '../rom/rom-identity';
import { isArchiveExtension } from '../components/archives';
import { assertUnredirectedPath } from '../components/filesystem/paths';
import { titleFromName } from './naming';

export class RomClassifier {
  public accepts(filename: string, tracks: ReadonlySet<string>, system: SystemDefinition): boolean {
    const extension = path.extname(filename).toLowerCase();
    if (extension === '.bin' && tracks.has(path.basename(filename).toLowerCase())) {
      return false;
    }
    return isArchiveExtension(extension) || system.extensions.includes(extension);
  }

  public async classify(root: string, filename: string, system: SystemDefinition): Promise<Rom> {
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
      system: system.name,
      folder,
      filename: basename,
      bytes: info.size
    };
  }
}
