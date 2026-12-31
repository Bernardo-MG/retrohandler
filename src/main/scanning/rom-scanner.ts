import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import type { SystemDefinition } from '../../contracts/systems';
import type { ScanProgress, ScanWarning } from '../../contracts/library/rom-scan';
import { isArchiveExtension } from '../components/archives';
import { DirectoryWalker } from '../components/filesystem/directory-walker';
import { assertUnredirectedPath, childOf } from '../components/filesystem/paths';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../systems';
import { throwIfCancelled } from '../components/cancellation';
import { DiscDescriptorReader } from '../rom/disc-descriptor-reader';
import type { ScanOptions } from './scan-options';
import type { RomRegistrationInput } from '../../domain/repositories/rom';
import { discoverLaunchPaths } from './launch-paths';

const MAX_FILES = 250_000;
const MAX_WARNINGS = 10_000;
const FOLDER_SYSTEMS = new Set(['dos', 'scummvm']);

/** A discovered release and its absolute physical file paths. */
export type DiscoveredRom = RomRegistrationInput;

export interface RomScanResult {
  root: string;
  systemId: string;
  roms: DiscoveredRom[];
  ignored: number;
  warnings: ScanWarning[];
}

function fileKey(filename: string): string {
  const normalized = path.normalize(filename);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/** Discover one logical release per entry, independent of persistence or Electron. */
export class RomScanner {

  constructor(
    private readonly catalogue: () => SystemCatalogue = createDefaultSystemCatalogue,
    private readonly walker = new DirectoryWalker(15),
    private readonly descriptors = new DiscDescriptorReader()
  ) {}

  // Public methods

  public async scan(folder: string, systemId: string, options: ScanOptions = {}): Promise<RomScanResult> {
    throwIfCancelled(options.signal, 'Scan cancelled.');
    const system = this.catalogue().get(systemId);
    if (!system) {
      throw new Error(`Unknown system: ${systemId}`);
    }
    const root = await this.walker.resolveRoot(folder);
    const warnings: ScanWarning[] = [];
    const files = new Map<string, string>();
    const progress: ScanProgress = {
      phase: 'discovering',
      filesVisited: 0,
      romsFound: 0,
      directoriesVisited: 0,
      ignored: 0,
      warnings: 0,
      currentPath: root
    };
    const report = (filename: string) => {
      options.onProgress?.({ ...progress, currentPath: filename });
      throwIfCancelled(options.signal, 'Scan cancelled.');
    };
    const warn = (filename: string, error: unknown) => {
      if (warnings.length >= MAX_WARNINGS) {
        throw new Error('Scan warning limit exceeded.');
      }
      warnings.push({
        relativePath: path.relative(root, filename),
        message: error instanceof Error ? error.message : String(error)
      });
      progress.warnings = warnings.length;
    };
    report(root);
    for await (const listing of this.walker.walk(root, {
      signal: options.signal,
      onWarning: warn,
      onFileVisited: (filename) => {
        progress.filesVisited++;
        if (progress.filesVisited % 50 === 0) {
          report(filename);
        }
      }
    })) {
      progress.directoriesVisited++;
      for (const filename of listing.files) {
        throwIfCancelled(options.signal, 'Scan cancelled.');
        const key = fileKey(filename);
        if (!options.registeredFiles?.has(key)) {
          if (files.has(key)) {
            throw new Error(`Duplicate filesystem location: ${filename}`);
          }
          if (files.size >= MAX_FILES) {
            throw new Error(`Scan limit (${MAX_FILES.toLocaleString()} files) exceeded.`);
          }
          files.set(key, filename);
        }
      }
      report(listing.directory);
      await setImmediate();
    }
    progress.phase = 'preparing';
    report(root);
    const roms: DiscoveredRom[] = [];
    const remaining = this.collectDirectories(root, system, files, roms);
    const candidates = [...remaining.values()]
      .filter((filename) => this.accepts(filename, system))
      .sort((left, right) => left.localeCompare(right));
    const graph = new Map<string, string[]>();
    const pending = candidates.filter((filename) => this.isDescriptor(filename));
    const scheduled = new Set(pending.map(fileKey));
    const referenced = new Set<string>();
    const incomplete = new Set<string>();
    let references = 0;
    for (const filename of pending) {
      throwIfCancelled(options.signal, 'Scan cancelled.');
      await assertUnredirectedPath(root, filename);
      const dependencies: string[] = [];
      const names = await this.descriptors.readReferences(filename);
      if (!names.size) {
        incomplete.add(fileKey(filename));
      }
      for (const name of names) {
        throwIfCancelled(options.signal, 'Scan cancelled.');
        if (++references > MAX_FILES) {
          throw new Error('Scan descriptor reference limit exceeded.');
        }
        const target = this.descriptors.resolveReference(root, filename, name);
        if (options.registeredFiles?.has(fileKey(target))) {
          throw new Error(`Descriptor references an already registered ROM file: ${name}`);
        }
        const actual = remaining.get(fileKey(target));
        if (actual === undefined) {
          incomplete.add(fileKey(filename));
          warn(filename, new Error(`Missing descriptor dependency: ${name}`));
        } else {
          dependencies.push(actual);
          const key = fileKey(actual);
          referenced.add(key);
          if (this.isDescriptor(actual) && !scheduled.has(key)) {
            scheduled.add(key);
            pending.push(actual);
          }
        }
      }
      await assertUnredirectedPath(root, filename);
      graph.set(fileKey(filename), dependencies);
      report(filename);
    }
    const claimed = new Set<string>();
    const visitedDescriptors = new Set<string>();
    for (const filename of candidates) {
      throwIfCancelled(options.signal, 'Scan cancelled.');
      if (!referenced.has(fileKey(filename))) {
        const members = this.collectMembers(filename, graph, visitedDescriptors, options.signal);
        for (const member of members) {
          const key = fileKey(member);
          if (claimed.has(key)) {
            throw new Error(`Physical file belongs to multiple discovered ROMs: ${member}`);
          }
          claimed.add(key);
        }
        roms.push({
          ...this.release(system.id, filename, members),
          descriptorKnown: members.every((member) => !incomplete.has(fileKey(member)))
        });
        progress.romsFound = roms.length;
        if (roms.length % 50 === 0) {
          report(filename);
          await setImmediate();
        }
      }
    }
    // A closed descriptor cycle has no unreferenced root. Never silently omit it.
    if ([...graph.keys()].some((key) => !visitedDescriptors.has(key))) {
      throw new Error('Circular disc descriptor or playlist references.');
    }
    const ignored = remaining.size - claimed.size;
    for (const rom of roms) {
      Object.assign(
        rom,
        discoverLaunchPaths(rom, graph, fileKey, this.descriptors, system.autoSelectEntryPoint === true)
      );
    }
    roms.sort((left, right) => left.title.localeCompare(right.title));
    progress.romsFound = roms.length;
    progress.ignored = ignored;
    report(root);
    return { root, systemId, roms, ignored, warnings };
  }

  // Private methods

  private accepts(filename: string, system: SystemDefinition): boolean {
    const extension = path.extname(filename).toLowerCase();
    return (
      isArchiveExtension(extension) ||
      system.extensions.includes(extension) ||
      (system.extensions.some((extension) => ['.cue', '.gdi', '.chd', '.iso'].includes(extension)) &&
        this.descriptors.isPlaylist(filename))
    );
  }

  private collectDirectories(
    root: string,
    system: SystemDefinition,
    files: ReadonlyMap<string, string>,
    roms: DiscoveredRom[]
  ): ReadonlyMap<string, string> {
    if (!FOLDER_SYSTEMS.has(system.id)) {
      return files;
    }
    const groups = new Map<string, string[]>();
    const remaining = new Map<string, string>();
    for (const [key, filename] of files) {
      const [first, ...rest] = path.relative(root, filename).split(path.sep);
      if (rest.length) {
        const members = groups.get(first) ?? [];
        members.push(filename);
        groups.set(first, members);
      } else {
        remaining.set(key, filename);
      }
    }
    for (const [entryName, members] of groups) {
      roms.push({
        path: root,
        entryName,
        systemId: system.id,
        title: entryName.trim() || entryName,
        files: members.sort()
      });
    }
    return remaining;
  }

  private collectMembers(
    entry: string,
    graph: ReadonlyMap<string, readonly string[]>,
    visitedDescriptors: Set<string>,
    signal?: AbortSignal
  ): string[] {
    const members = new Map<string, string>();
    const active = new Set<string>();
    const boundary = path.dirname(entry);
    const visit = (filename: string, depth: number): void => {
      throwIfCancelled(signal, 'Scan cancelled.');
      const key = fileKey(filename);
      if (active.has(key)) {
        throw new Error(`Circular disc descriptor reference: ${filename}`);
      }
      if (depth > 64) {
        throw new Error('Disc descriptor nesting limit exceeded.');
      }
      if (!childOf(boundary, filename)) {
        throw new Error(`Descriptor dependency escapes ROM directory: ${filename}`);
      }
      if (!members.has(key)) {
        members.set(key, filename);
        const dependencies = graph.get(key);
        if (dependencies) {
          active.add(key);
          visitedDescriptors.add(key);
          for (const dependency of dependencies) {
            visit(dependency, depth + 1);
          }
          active.delete(key);
        }
      }
    };
    visit(entry, 0);
    return [...members.values()];
  }

  private isDescriptor(filename: string): boolean {
    return this.descriptors.supports(filename) || this.descriptors.isPlaylist(filename);
  }

  private release(systemId: string, filename: string, files: readonly string[]): DiscoveredRom {
    const entryName = path.basename(filename);
    return {
      path: path.dirname(filename),
      entryName,
      title: path.parse(entryName).name.trim() || entryName,
      systemId,
      files
    };
  }

}
