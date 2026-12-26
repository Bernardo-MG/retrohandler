import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import { throwIfCancelled } from '../../cancellation';
import { ProcessExecution } from '../../processes/process-execution';

const MAX_LISTING_BYTES = 16 * 1024 * 1024;
const MAX_DIAGNOSTIC_LENGTH = 2048;
const DIAGNOSTIC_SUMMARY_LENGTH = 300;

/** Execute 7-Zip commands and preserve process errors and cancellation. */
export class SevenZipExtractor {

  constructor(private readonly executable: string) {}

  // Public methods

  public extract(filename: string, entryName: string, signal?: AbortSignal): Readable {
    // Disable wildcard expansion so an archive entry is matched literally.
    const execution = this.spawnCommand(['x', '-so', '-bd', '-y', '-spd', '--', filename, entryName], signal);
    return execution.stream('7-Zip extraction failed');
  }

  public async list(filename: string, signal?: AbortSignal): Promise<string> {
    const execution = this.spawnCommand(['l', '-slt', '-bd', '--', filename], signal);
    try {
      const listing = await execution.collect(MAX_LISTING_BYTES);
      throwIfCancelled(signal);
      if (listing.exceededLimit) {
        throw new Error('Archive listing exceeds limit.');
      }
      if (listing.code !== 0) {
        throw new Error(`7-Zip cannot read archive (${listing.code ?? -1}): ${execution.summary}`);
      }
      return listing.text;
    } catch (error) {
      throwIfCancelled(signal);
      throw error;
    }
  }

  // Private methods

  private spawnCommand(args: string[], signal?: AbortSignal): ProcessExecution {
    throwIfCancelled(signal);
    const child = spawn(this.executable, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      signal
    });
    return new ProcessExecution(child, MAX_DIAGNOSTIC_LENGTH, DIAGNOSTIC_SUMMARY_LENGTH);
  }

}
