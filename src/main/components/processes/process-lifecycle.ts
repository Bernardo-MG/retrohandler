import type { ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';

export type PipedProcess = ChildProcessByStdio<null, Readable, Readable>;

export function stopProcess(child: PipedProcess): void {
  if (child.exitCode === null && child.signalCode === null && !child.killed) {
    child.kill();
  }
}

export function onProcessError(child: PipedProcess, handler: (error: Error) => void): void {
  child.on('error', handler);
  child.stdout.on('error', handler);
  child.stderr.on('error', handler);
}

export function waitForExit(child: PipedProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    onProcessError(child, reject);
    child.once('close', (code) => resolve(code ?? -1));
  });
}
