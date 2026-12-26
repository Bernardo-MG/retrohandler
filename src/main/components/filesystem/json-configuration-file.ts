import path from 'node:path';
import { FileWriter } from './file-writer';
import { readRegularSync } from './file-reader';
import { DirectoryIdentity } from './directory-identity';

/** Owns JSON file access and its size policy, not the configuration schema. */
export class JsonConfigurationFile {

  constructor(
    public readonly filePath: string,
    private readonly maxBytes = 1024 * 1024
  ) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
      throw new Error('Invalid configuration size limit.');
    }
  }

  // Public methods

  public static isMissing(error: unknown): boolean {
    return (error as NodeJS.ErrnoException)?.code === 'ENOENT';
  }

  public read(): unknown {
    const directory = DirectoryIdentity.observe(path.dirname(this.filePath));
    const file = path.join(directory.canonical, path.basename(this.filePath));
    let bytes: Buffer;
    try {
      bytes = readRegularSync(file, this.maxBytes);
    } catch (error) {
      directory.assertUnchanged();
      if (error instanceof RangeError) {
        throw new RangeError('Invalid configuration file: exceeds the size limit.', { cause: error });
      }
      if (JsonConfigurationFile.isMissing(error)) {
        throw error;
      }
      throw new Error(`Invalid configuration file: ${String(error)}`, { cause: error });
    }
    directory.assertUnchanged();
    return JSON.parse(bytes.toString('utf8'));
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
    FileWriter.writeAtomicSync(this.filePath, data);
  }

}
