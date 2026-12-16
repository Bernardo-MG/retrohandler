import path from 'node:path';
import type { ScanProgress, ScanWarning, SystemDefinition } from '../../shared';
import type { DiscoveredRom } from '../contracts/collection';
import { isArchiveExtension } from '../components/archives';
import { DirectoryWalker } from '../components/filesystem/directory-walker';
import { assertUnredirectedPath, childOf } from '../components/filesystem/paths';
import { createDefaultSystemCatalogue, type SystemCatalogue } from '../systems';
import { throwIfCancelled } from '../utils/cancellation';
import { DiscDescriptorReader } from './disc-descriptor-reader';
import type { ScanOptions } from './scan-options';

const MAX_FILES = 250_000;
const MAX_WARNINGS = 10_000;
const FOLDER_SYSTEMS = new Set(['dos', 'scummvm']);

export interface LogicalScanResult {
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
export class LogicalRomScanner {
  constructor(
    private readonly catalogue: () => SystemCatalogue = createDefaultSystemCatalogue,
    private readonly walker = new DirectoryWalker(15),
    private readonly descriptors = new DiscDescriptorReader()
  ) {}

  public async scan(folder: string, systemId: string, options: ScanOptions = {}): Promise<LogicalScanResult> {
    throwIfCancelled(options.signal, 'Scan cancelled.');
    const system = this.catalogue().get(systemId);
    if (!system) {
      throw new Error(`Unknown system: ${systemId}`);
    }
    const root = await this.walker.resolveRoot(folder);
    const warnings: ScanWarning[] = [];
    const files = new Map<string, string>();
    const progress: ScanProgress = {
      filesVisited: 0,
      gamesFound: 0,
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
    for await (const listing of this.walker.walk(root, { signal: options.signal, onWarning: warn })) {
      progress.directoriesVisited++;
      for (const filename of listing.files) {
        throwIfCancelled(options.signal, 'Scan cancelled.');
        const key = fileKey(filename);
        if (files.has(key)) {
          throw new Error(`Duplicate filesystem location: ${filename}`);
        }
        if (files.size >= MAX_FILES) {
          throw new Error(`Scan limit (${MAX_FILES.toLocaleString()} files) exceeded.`);
        }
        files.set(key, filename);
        progress.filesVisited++;
        if (progress.filesVisited % 50 === 0) {
          report(filename);
        }
      }
      report(listing.directory);
    }
    const roms: DiscoveredRom[] = [];
    const remaining = this.collectDirectories(root, system, files, roms);
    const candidates = [...remaining.values()]
      .filter((filename) => this.accepts(filename, system))
      .sort((left, right) => left.localeCompare(right));
    const graph = new Map<string, string[]>();
    const pending = candidates.filter((filename) => this.isDescriptor(filename));
    const scheduled = new Set(pending.map(fileKey));
    const referenced = new Set<string>();
    let references = 0;
    for (const filename of pending) {
      throwIfCancelled(options.signal, 'Scan cancelled.');
      await assertUnredirectedPath(root, filename);
      const dependencies: string[] = [];
      for (const name of await this.descriptors.readReferences(filename)) {
        throwIfCancelled(options.signal, 'Scan cancelled.');
        if (++references > MAX_FILES) {
          throw new Error('Scan descriptor reference limit exceeded.');
        }
        const target = this.resolveReference(root, filename, name);
        const actual = remaining.get(fileKey(target));
        if (actual === undefined) {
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
        roms.push(this.release(system.id, filename, members));
        progress.gamesFound = roms.length;
        if (roms.length % 50 === 0) {
          report(filename);
        }
      }
    }
    // A closed descriptor cycle has no unreferenced root. Never silently omit it.
    if ([...graph.keys()].some((key) => !visitedDescriptors.has(key))) {
      throw new Error('Circular disc descriptor or playlist references.');
    }
    const ignored = remaining.size - claimed.size;
    roms.sort((left, right) => left.title.localeCompare(right.title));
    progress.gamesFound = roms.length;
    progress.ignored = ignored;
    report(root);
    return { root, systemId, roms, ignored, warnings };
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

  private accepts(filename: string, system: SystemDefinition): boolean {
    const extension = path.extname(filename).toLowerCase();
    return (
      isArchiveExtension(extension) ||
      system.extensions.includes(extension) ||
      (system.extensions.some((extension) => ['.cue', '.gdi', '.chd', '.iso'].includes(extension)) &&
        this.descriptors.isPlaylist(filename))
    );
  }

  private isDescriptor(filename: string): boolean {
    return this.descriptors.supports(filename) || this.descriptors.isPlaylist(filename);
  }

  private resolveReference(root: string, descriptor: string, reference: string): string {
    if (
      !reference ||
      /[\0:]/.test(reference) ||
      path.win32.isAbsolute(reference) ||
      path.posix.isAbsolute(reference)
    ) {
      throw new Error(`Invalid descriptor reference in ${descriptor}: ${reference}`);
    }
    const target = path.resolve(path.dirname(descriptor), reference.replace(/[/\\]/g, path.sep));
    if (!childOf(root, target)) {
      throw new Error(`Descriptor reference escapes scan directory: ${reference}`);
    }
    return target;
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
