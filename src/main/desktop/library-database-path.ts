import { lstatSync } from 'node:fs';
import path from 'node:path';

/** Refuse to silently abandon an existing library when the database filename changes. */
export function resolveLibraryDatabasePath(root: string): string {
  const previous = path.join(root, 'library.sqlite');
  const target = path.join(root, 'retrohandler.sqlite');
  const previousFiles = [previous, `${previous}-wal`, `${previous}-shm`, `${previous}-journal`];
  if (previousFiles.some((file) => lstatSync(file, { throwIfNoEntry: false }) !== undefined)) {
    throw new Error(
      `Previous library database files remain at ${previous}. Back them up and rename the library to ${target} ` +
        'with RetroHandler closed before starting again. Do not overwrite an existing database or discard SQLite sidecar files.'
    );
  }
  return target;
}
