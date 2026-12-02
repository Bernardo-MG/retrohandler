import { randomUUID } from 'node:crypto';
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
import path from 'node:path';
import { statIfExistsSync } from './file-reader';

/** Write and flush a new sibling file, then atomically replace a regular destination. */
export function writeAtomicFile(file: string, data: string | Buffer): void {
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
