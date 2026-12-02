import { spawn } from 'node:child_process';
import { PassThrough, type Readable } from 'node:stream';
import { throwIfCancelled } from '../../../utils/cancellation';
import { ProcessErrorOutput } from '../../processes/process-error-output';
import {
  onProcessError,
  stopProcess,
  waitForExit,
  type PipedProcess
} from '../../processes/process-lifecycle';
import { BoundedProcessOutput } from '../../processes/bounded-process-output';

const MAX_LISTING_BYTES = 16 * 1024 * 1024;
const MAX_DIAGNOSTIC_LENGTH = 2048;
const DIAGNOSTIC_SUMMARY_LENGTH = 300;

/** Execute 7-Zip commands and preserve process errors and cancellation. */
export class SevenZipExtractor {
  constructor(private readonly executable: string) {}

  public extract(filename: string, entryName: string, signal?: AbortSignal): Readable {
    // Disable wildcard expansion so an archive entry is matched literally.
    const child = this.spawnCommand(['x', '-so', '-bd', '-y', '-spd', '--', filename, entryName], signal);
    return this.streamExtractionOutput(child);
  }

  public async list(filename: string, signal?: AbortSignal): Promise<string> {
    const child = this.spawnCommand(['l', '-slt', '-bd', '--', filename], signal);
    const listing = new BoundedProcessOutput(child, MAX_LISTING_BYTES);
    const diagnostics = this.collectDiagnostics(child);
    try {
      const code = await waitForExit(child);
      throwIfCancelled(signal);
      if (listing.exceededLimit) {
        throw new Error('Archive listing exceeds limit.');
      }
      if (code !== 0) {
        throw new Error(`7-Zip cannot read archive (${code}): ${diagnostics.summary}`);
      }
      return listing.text;
    } catch (error) {
      stopProcess(child);
      throwIfCancelled(signal);
      throw error;
    }
  }

  private spawnCommand(args: string[], signal?: AbortSignal): PipedProcess {
    throwIfCancelled(signal);
    return spawn(this.executable, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      signal
    });
  }

  private collectDiagnostics(child: PipedProcess): ProcessErrorOutput {
    return new ProcessErrorOutput(child.stderr, MAX_DIAGNOSTIC_LENGTH, DIAGNOSTIC_SUMMARY_LENGTH);
  }

  private streamExtractionOutput(child: PipedProcess): Readable {
    const diagnostics = this.collectDiagnostics(child);
    const output = new PassThrough();
    // An awaiting caller may not have attached its stream consumer yet.
    // Destroyed streams retain their error for subsequent readers.
    output.on('error', () => undefined);
    const fail = (error: Error) => output.destroy(error);
    onProcessError(child, fail);
    // Wait for process success even if stdout ends early.
    child.stdout.pipe(output, { end: false });
    child.once('close', (code) => this.completeExtraction(output, code, diagnostics));
    output.once('close', () => stopProcess(child));
    return output;
  }

  private completeExtraction(
    output: PassThrough,
    code: number | null,
    diagnostics: ProcessErrorOutput
  ): void {
    if (code === 0) {
      output.end();
      return;
    }
    output.destroy(new Error(`7-Zip extraction failed (${code}): ${diagnostics.summary}`));
  }
}
