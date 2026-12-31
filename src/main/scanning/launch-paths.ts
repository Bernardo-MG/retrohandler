import path from 'node:path';
import type { RomRegistrationInput } from '../../domain/repositories/rom';
import { romRelativePath } from '../../domain/model/rom-relative-path';
import type { DiscDescriptorReader } from '../rom/disc-descriptor-reader';

const EXECUTABLES = new Set(['.exe', '.com', '.bat']);
const DISKS = new Set(['.cue', '.gdi', '.chd', '.iso', '.adf', '.d64', '.d71', '.d81', '.fdi', '.dsk', '.imd', '.ipf']);

/** Derive launch paths from discovery, without opening additional files. */
export function discoverLaunchPaths(
  rom: RomRegistrationInput,
  graph: ReadonlyMap<string, readonly string[]>,
  key: (filename: string) => string,
  descriptors: Pick<DiscDescriptorReader, 'isPlaylist' | 'supports'>
): Pick<RomRegistrationInput, 'entryPoints' | 'disks'> {
  const entry = path.join(rom.path, rom.entryName);
  const relative = (filename: string) => romRelativePath(path.relative(rom.path, filename));
  const extension = (filename: string) => path.extname(filename).toLowerCase();
  const isDisk = (filename: string) => DISKS.has(extension(filename)) || descriptors.supports(filename);
  const entryIsFile = rom.files.some((filename) => key(filename) === key(entry));
  const entries: string[] = [];
  const disks: string[] = [];
  if (entryIsFile) {
    if (descriptors.isPlaylist(entry)) {
      const visit = (filename: string): void => {
        if (descriptors.isPlaylist(filename)) {
          for (const child of graph.get(key(filename)) ?? []) {
            visit(child);
          }
        } else {
          disks.push(filename);
        }
      };
      visit(entry);
    } else if (isDisk(entry)) {
      disks.push(entry);
    } else {
      entries.push(entry);
    }
  } else {
    for (const filename of rom.files) {
      if (EXECUTABLES.has(extension(filename))) {
        entries.push(filename);
      } else if (isDisk(filename)) {
        disks.push(filename);
      }
    }
  }
  return {
    entryPoints: [...new Set(entries)].map((filename) => ({ relativePath: relative(filename), label: null })),
    disks: [...new Set(disks)].map((filename, index) => ({
      relativePath: relative(filename),
      number: null,
      side: null,
      label: null,
      order: index + 1
    }))
  };
}
