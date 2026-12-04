import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { writeAtomicFile } from './atomic-file-writer';

/** Owns JSON file access and its size policy, not the configuration schema. */
export class JsonConfigurationFile {
  constructor(
    public readonly filePath: string,
    private readonly maxBytes = 1024 * 1024
  ) {}

  public static isMissing(error: unknown): boolean {
    return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
  }

  public read(): unknown {
    if (!lstatSync(path.dirname(this.filePath)).isDirectory()) {
      throw new Error('Configuration directory is not a regular directory.');
    }
    const stat = lstatSync(this.filePath);
    if (!stat.isFile()) {
      throw new Error('Invalid configuration file: path is not a regular file.');
    }
    if (stat.size > this.maxBytes) {
      throw new RangeError('Invalid configuration file: exceeds the size limit.');
    }
    return JSON.parse(readFileSync(this.filePath, 'utf8'));
  }

  public write(value: unknown): void {
    const json = JSON.stringify(value, null, 2);
    if (json === undefined) {
      throw new Error('Invalid configuration value.');
    }
    const data = json + '\n';
    if (Buffer.byteLength(data) > this.maxBytes) {
      throw new Error('Configuration exceeds the size limit.');
    }
    writeAtomicFile(this.filePath, data);
  }
}
