import {
  closeSync,
  fstatSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeFileSync,
  type Stats
} from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readRegular, statIfExistsSync } from './file-reader';
import { resolveSafeDirectorySync } from './paths';
import { DirectoryIdentity } from './directory-identity';
import { RegularFileIdentity } from './regular-file-identity';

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

  // Public methods

  /** Open exclusively, flush, and return the identity of the file that was created. */
  public static async createExclusive(file: string, content: Buffer): Promise<Stats> {
    const directory = DirectoryIdentity.observe(path.dirname(file));
    const target = path.join(directory.canonical, path.basename(file));
    const handle = await open(target, 'wx', 0o600);
    let identity: Stats | undefined;
    try {
      try {
        identity = await handle.stat();
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(target, identity);
        await handle.writeFile(content);
        await handle.sync();
      } finally {
        await handle.close();
      }
      directory.assertUnchanged();
      return this.writtenIdentity(target, identity, content.length);
    } catch (error) {
      if (identity) {
        this.removeOwned(target, directory, identity);
      }
      throw error;
    }
  }

  /** Back up the previously read bytes before replacing a file. Report the backup even if replacement fails. */
  public async replaceWithBackup(replacement: FileReplacement): Promise<void> {
    const { targetPath, newContent, previousContent, maxBytes, onBackup } = replacement;
    const directory = DirectoryIdentity.observe(path.dirname(targetPath));
    const target = path.join(directory.canonical, path.basename(targetPath));
    const suffix = randomUUID();
    const backup = `${target}.${this.backupTag}-${suffix}.bak`;
    const temp = path.join(directory.canonical, `.replacement-${suffix}.tmp`);
    const identity = await FileWriter.createExclusive(temp, newContent);
    let published = false;
    try {
      directory.assertUnchanged();
      const backupIdentity = await FileWriter.createExclusive(backup, previousContent);
      directory.assertUnchanged();
      FileWriter.assertWritten(backup, backupIdentity);
      // Report the caller's path spelling (for example a Windows short directory alias).
      onBackup(path.join(path.dirname(targetPath), path.basename(backup)));
      directory.assertUnchanged();
      const before = statIfExistsSync(target);
      const current = await readRegular(target, maxBytes);
      directory.assertUnchanged();
      const after = statIfExistsSync(target);
      if (
        !before ||
        !after ||
        !RegularFileIdentity.sameVersion(before, after) ||
        current === null ||
        !current.equals(previousContent)
      ) {
        throw new Error(`File changed before replacement: ${targetPath}`);
      }
      FileWriter.assertWritten(backup, backupIdentity);
      FileWriter.assertWritten(temp, identity);
      renameSync(temp, target);
      published = true;
    } finally {
      if (!published) {
        FileWriter.removeOwned(temp, directory, identity);
      }
    }
  }

  /** Publish content from an exclusively created sibling with a caller-owned naming policy. */
  public static async writeAtomic(file: string, content: Buffer, temporaryName: string): Promise<void> {
    if (
      !temporaryName ||
      path.basename(temporaryName) !== temporaryName ||
      temporaryName === '.' ||
      temporaryName === '..'
    ) {
      throw new Error('Invalid temporary filename.');
    }
    const directory = DirectoryIdentity.observe(path.dirname(file));
    const target = path.join(directory.canonical, path.basename(file));
    const temporary = path.join(directory.canonical, temporaryName);
    if (target === temporary) {
      throw new Error('Temporary filename equals destination.');
    }
    const previous = this.regularDestination(target);
    const identity = await this.createExclusive(temporary, content);
    let published = false;
    try {
      directory.assertUnchanged();
      this.assertWritten(temporary, identity);
      const current = this.regularDestination(target);
      if (previous ? !current || !RegularFileIdentity.sameVersion(previous, current) : current !== null) {
        throw new Error(`File changed before replacement: ${target}`);
      }
      renameSync(temporary, target);
      published = true;
    } finally {
      if (!published) {
        this.removeOwned(temporary, directory, identity);
      }
    }
  }

  /** Write and flush a new sibling file, then atomically replace a regular destination. */
  public static writeAtomicSync(file: string, data: string | Buffer): void {
    const folder = resolveSafeDirectorySync(path.dirname(file));
    mkdirSync(folder, { recursive: true });
    const directory = DirectoryIdentity.observe(path.dirname(file));
    const target = path.join(directory.canonical, path.basename(file));
    const previous = this.regularDestination(target);
    const temporary = `${target}.tmp-${randomUUID()}`;
    const fd = openSync(temporary, 'wx', 0o600);
    let identity: Stats | undefined;
    let published = false;
    try {
      try {
        identity = fstatSync(fd);
        directory.assertUnchanged();
        RegularFileIdentity.assertOwnedSync(temporary, identity);
        writeFileSync(fd, data);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      directory.assertUnchanged();
      const written = this.writtenIdentity(temporary, identity, Buffer.byteLength(data));
      const current = this.regularDestination(target);
      if (previous ? !current || !RegularFileIdentity.sameVersion(previous, current) : current !== null) {
        throw new Error(`File changed before replacement: ${target}`);
      }
      this.assertWritten(temporary, written);
      renameSync(temporary, target);
      published = true;
    } finally {
      if (identity && !published) {
        this.removeOwned(temporary, directory, identity);
      }
    }
  }

  // Private methods

  private static assertWritten(file: string, identity: Stats): void {
    const current = statIfExistsSync(file);
    if (!current || !RegularFileIdentity.sameVersion(identity, current)) {
      throw new Error(`File identity or contents changed: ${file}`);
    }
  }

  private static regularDestination(file: string): Stats | null {
    const existing = statIfExistsSync(file);
    if (existing && !existing.isFile()) {
      throw new Error('Destination path is not a regular file.');
    }
    return existing;
  }

  private static removeOwned(file: string, directory: DirectoryIdentity, identity: Stats): void {
    directory.assertUnchanged();
    if (RegularFileIdentity.assertOwnedSync(file, identity, true)) {
      rmSync(file, { force: true });
    }
  }

  /** Capture the final version after close, when Windows has finalized write timestamps. */
  private static writtenIdentity(file: string, identity: Stats, size: number): Stats {
    const written = RegularFileIdentity.assertOwnedSync(file, identity);
    if (!written || written.size !== size) {
      throw new Error(`File contents changed: ${file}`);
    }
    return written;
  }

}
