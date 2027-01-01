import { lstat, opendir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { throwIfCancelled } from '../cancellation';
import { assertUnredirectedPath } from './paths';

export interface DirectoryListing {
  directory: string;
  files: readonly string[];
}

interface WalkOptions {
  signal?: AbortSignal;
  onWarning?: (filename: string, error: unknown) => void;
  onFileVisited?: (filename: string) => void;
  onDirectoryFinished?: (directory: string) => void;
}

type PendingDirectory = { directory: string; depth: number };
type DirectoryContents = DirectoryListing & { subdirectories: string[] };

/** Read-only depth-first traversal; skip hidden child directories and links. */
export class DirectoryWalker {

  constructor(
    private readonly maxDepth: number,
    private readonly maxEntries = 500_000
  ) {}

  // Public methods

  public async resolveRoot(folder: string): Promise<string> {
    const root = await realpath(folder);
    if (!(await lstat(root)).isDirectory()) {
      throw new Error('Please choose a directory.');
    }
    return root;
  }

  public async *walk(root: string, options: WalkOptions = {}): AsyncGenerator<DirectoryListing> {
    const pending: PendingDirectory[] = [{ directory: root, depth: 0 }];
    const budget = { visited: 0 };
    while (pending.length) {
      throwIfCancelled(options.signal);
      const current = pending.pop()!;
      const contents = await this.readOrSkip(root, current.directory, options, budget);
      if (contents) {
        yield { directory: contents.directory, files: contents.files };
        for (const directory of contents.subdirectories) {
          throwIfCancelled(options.signal);
          if (current.depth >= this.maxDepth) {
            options.onWarning?.(directory, new Error('Maximum scan depth reached.'));
          } else if (!path.basename(directory).startsWith('.')) {
            pending.push({ directory, depth: current.depth + 1 });
          }
        }
      }
      options.onDirectoryFinished?.(current.directory);
    }
    throwIfCancelled(options.signal);
  }

  // Private methods

  private async readDirectory(
    root: string,
    directory: string,
    budget: { visited: number },
    options: WalkOptions
  ): Promise<DirectoryContents> {
    await assertUnredirectedPath(root, directory);
    if (!(await lstat(directory)).isDirectory()) {
      throw new Error('Not a regular directory.');
    }
    const files: string[] = [];
    const subdirectories: string[] = [];
    for await (const entry of await opendir(directory)) {
      throwIfCancelled(options.signal);
      if (++budget.visited > this.maxEntries) {
        throw new Error(`Scan traversal limit (${this.maxEntries.toLocaleString()} entries) exceeded.`);
      }
      if (!entry.isSymbolicLink()) {
        const filename = path.join(directory, entry.name);
        if (entry.isFile()) {
          files.push(filename);
          options.onFileVisited?.(filename);
        } else if (entry.isDirectory()) {
          subdirectories.push(filename);
        }
      }
    }
    await assertUnredirectedPath(root, directory);
    return { directory, files, subdirectories };
  }

  private async readOrSkip(
    root: string,
    directory: string,
    options: WalkOptions,
    budget: { visited: number }
  ): Promise<DirectoryContents | null> {
    try {
      return await this.readDirectory(root, directory, budget, options);
    } catch (error) {
      throwIfCancelled(options.signal);
      if (directory === root || budget.visited > this.maxEntries) {
        throw error;
      }
      // A partial scan must report unreadable children to report incomplete discovery.
      options.onWarning?.(directory, error);
      return null;
    }
  }

}
