import { stopProcess, type PipedProcess } from './process-lifecycle';

/** Keep the actual byte count bounded, even when output uses multibyte text. */
export class BoundedProcessOutput {
  private readonly chunks: Buffer[] = [];
  private size = 0;

  constructor(
    private readonly child: PipedProcess,
    private readonly maxBytes: number
  ) {
    child.stdout.on('data', (chunk: Buffer) => this.append(chunk));
  }

  public get exceededLimit(): boolean {
    return this.size > this.maxBytes;
  }

  public get text(): string {
    return Buffer.concat(this.chunks).toString('utf8');
  }

  private append(chunk: Buffer): void {
    if (this.exceededLimit) {
      return;
    }
    this.size += chunk.length;
    if (this.exceededLimit) {
      stopProcess(this.child);
      return;
    }
    this.chunks.push(chunk);
  }
}
