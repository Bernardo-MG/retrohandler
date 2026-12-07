import {
  closeSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readRegular, statIfExistsSync } from './file-reader';
import { assertSafeDirectory } from './paths';

type FileReplacement = {
  targetPath: string;
  newContent: Buffer;
  previousContent: Buffer;
  maxBytes: number;
  onBackup: (file: string) => void;
};

/** Exclusive creation and backed-up replacement with one naming policy. */
export class FileWriter {
  constructor(private readonly backupTag: string) {
    if (!/^[a-zA-Z0-9_-]+$/.test(backupTag)) {
      throw new Error('Invalid backup tag.');
    }
  }

  /** Write and flush a new sibling file, then atomically replace a regular destination. */
  public static writeAtomicSync(file: string, data: string | Buffer): void {
    const directory = path.dirname(file);
    mkdirSync(directory, { recursive: true });
    if (!lstatSync(directory).isDirectory()) {
      throw new Error('Destination directory is not a regular directory.');
    }
    const existing = statIfExistsSync(file);
    if (existing && !existing.isFile()) {
      throw new Error('Destination path is not a regular file.');
    }
    const temporary = `${file}.tmp-${randomUUID()}`;
    const fd = openSync(temporary, 'wx', 0o600);
    try {
      try {
        writeFileSync(fd, data);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(temporary, file);
    } finally {
      rmSync(temporary, { force: true });
    }
  }

  // Open exclusively so even a name collision cannot overwrite another file.
  // Flush the contents before considering a backup or replacement ready.
  public async createExclusive(file: string, content: Buffer): Promise<void> {
    const handle = await open(file, 'wx');
    try {
      try {
        await handle.writeFile(content);
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch (error) {
      await rm(file, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  /** Back up the previously read bytes before replacing a file. Report the backup even if replacement fails. */
  public async replaceWithBackup(replacement: FileReplacement): Promise<void> {
    const { targetPath, newContent, previousContent, maxBytes, onBackup } = replacement;
    const folder = path.dirname(targetPath);
    await assertSafeDirectory(folder);
    const suffix = randomUUID();
    const backup = `${targetPath}.${this.backupTag}-${suffix}.bak`;
    const temp = path.join(folder, `.replacement-${suffix}.tmp`);
    await this.createExclusive(temp, newContent);
    try {
      await this.createExclusive(backup, previousContent);
      onBackup(backup);
      await assertSafeDirectory(folder);
      const current = await readRegular(targetPath, maxBytes);
      if (current === null || !current.equals(previousContent)) {
        throw new Error(`File changed before replacement: ${targetPath}`);
      }
      await rename(temp, targetPath);
    } finally {
      await rm(temp, { force: true });
    }
  }
}
