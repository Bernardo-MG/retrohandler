import path from 'node:path';
import type { Rom, ScanResult, ScanWarning, SystemDefinition } from '../../shared';
import { throwIfCancelled } from '../utils/cancellation';
import type { ScanOptions } from './scan-options';

const MAX_FILES = 250_000;
const PROGRESS_INTERVAL = 50;
const MAX_WARNINGS = 10_000;

export class ScanJob {
  private readonly games: Rom[] = [];
  private readonly warnings: ScanWarning[] = [];
  private ignored = 0;
  private filesVisited = 0;
  private directoriesVisited = 0;

  constructor(
    readonly root: string,
    readonly system: SystemDefinition,
    private readonly options: ScanOptions
  ) {}

  public get signal(): AbortSignal | undefined {
    return this.options.signal;
  }

  public checkCancellation(): void {
    throwIfCancelled(this.signal, 'Scan cancelled.');
  }

  public visitDirectory(): void {
    this.directoriesVisited++;
  }

  public addGame(game: Rom): void {
    if (this.games.length >= MAX_FILES) {
      throw new Error(
        `Scan limit (${MAX_FILES.toLocaleString()} files) exceeded. Select a smaller ROM directory.`
      );
    }
    this.games.push(game);
  }

  public warn(filename: string, error: unknown): void {
    if (this.warnings.length >= MAX_WARNINGS) {
      throw new Error(
        `Scan warning limit (${MAX_WARNINGS.toLocaleString()}) exceeded. Select a smaller ROM directory.`
      );
    }
    this.warnings.push({
      relativePath: path.relative(this.root, filename),
      message: error instanceof Error ? error.message : String(error)
    });
  }

  public recordFile(filename: string, ignored: boolean): void {
    this.filesVisited++;
    if (ignored) {
      this.ignored++;
    }
    if (this.filesVisited % PROGRESS_INTERVAL === 0) {
      this.report(filename);
    }
  }

  public report(currentPath: string): void {
    this.options.onProgress?.({
      filesVisited: this.filesVisited,
      gamesFound: this.games.length,
      directoriesVisited: this.directoriesVisited,
      ignored: this.ignored,
      warnings: this.warnings.length,
      currentPath
    });
  }

  public finish(): ScanResult {
    this.checkCancellation();
    this.games.sort((left, right) => left.name.localeCompare(right.name));
    this.report(this.root);
    this.checkCancellation();
    return {
      source: this.root,
      systemId: this.system.id,
      games: this.games,
      ignored: this.ignored,
      scannedAt: new Date().toISOString(),
      warnings: this.warnings
    };
  }
}
