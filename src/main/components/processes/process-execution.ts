import type { ChildProcessByStdio } from 'node:child_process';
import { PassThrough, type Readable } from 'node:stream';

type PipedProcess = ChildProcessByStdio<null, Readable, Readable>;

/** Owns one child process and its diagnostics. Consume stdout using either collect or stream once. */
export class ProcessExecution {

  private readonly completion: Promise<number | null>;

  public get summary(): string {
    return this.diagnostics.slice(0, this.summaryLength);
  }

  private diagnostics = '';

  constructor(
    private readonly child: PipedProcess,
    private readonly maxDiagnosticLength: number,
    private readonly summaryLength: number
  ) {
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      this.diagnostics = (this.diagnostics + chunk).slice(-this.maxDiagnosticLength);
    });
    this.completion = new Promise((resolve, reject) => {
      child.on('error', reject);
      child.stdout.on('error', reject);
      child.stderr.on('error', reject);
      child.once('close', resolve);
    });
    // The consumer may attach after a spawn failure. Keep the original rejection available.
    void this.completion.catch(() => undefined);
  }

  // Lifecycle hooks

  private stop(): void {
    if (this.child.exitCode === null && this.child.signalCode === null && !this.child.killed) {
      this.child.kill();
    }
  }

  // Public methods

  public async collect(
    maxBytes: number
  ): Promise<{ code: number | null; text: string; exceededLimit: boolean }> {
    const chunks: Buffer[] = [];
    let size = 0;
    let exceededLimit = false;
    this.child.stdout.on('data', (chunk: Buffer) => {
      if (exceededLimit) {
        return;
      }
      size += chunk.length;
      if (size > maxBytes) {
        exceededLimit = true;
        this.stop();
        return;
      }
      chunks.push(chunk);
    });
    try {
      const code = await this.completion;
      return { code, text: Buffer.concat(chunks).toString('utf8'), exceededLimit };
    } finally {
      this.stop();
    }
  }

  public stream(failureMessage: string): Readable {
    const output = new PassThrough();
    // A caller awaiting the stream may attach its consumer after a process error.
    output.on('error', () => undefined);
    output.once('close', () => this.stop());
    this.child.stdout.pipe(output, { end: false });
    void this.completion.then(
      (code) => {
        if (code === 0) {
          output.end();
        } else {
          output.destroy(new Error(`${failureMessage} (${code}): ${this.summary}`));
        }
      },
      (error: Error) => output.destroy(error)
    );
    return output;
  }

}
