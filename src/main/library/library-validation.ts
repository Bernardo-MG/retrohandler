import type { RomEntryPointData } from '../../domain/model/rom-entry-point';
import type { RomDiskData } from '../../domain/model/rom-disk';
import { romRelativePath } from '../../domain/model/rom-relative-path';
import { isRecord, isText } from '../../contracts/validation';
import type { LibraryBrowseQuery } from '../../contracts/library/library-browse';
import { parseRomId, parseRecordId } from '../ipc/validation';

const MAX_BATCH = 250_000;

export function parseRomIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > MAX_BATCH) {
    throw new Error('Invalid ROM selection.');
  }
  return [...new Set(Array.from(value, parseRomId))];
}

export function parseGameTitle(value: unknown): string {
  if (!isText(value, 1024) || !value.trim() || value.includes('\0')) {
    throw new Error('Invalid game title.');
  }
  return value;
}

/** The library reader owns filter and page validation, including semantic status values. */
export function parseLibraryQuery(value: unknown): LibraryBrowseQuery {
  if (!isRecord(value)) {
    throw new Error('Invalid library query.');
  }
  return value as unknown as LibraryBrowseQuery;
}

function launchPath(value: unknown): string {
  if (!isText(value, 4096)) {
    throw new Error('Invalid launch path.');
  }
  return romRelativePath(value);
}

function launchLabel(value: unknown): string | null {
  if (value === null) {
    return null;
  }
  if (!isText(value, 1024) || /[\0\r\n]/.test(value)) {
    throw new Error('Invalid launch label.');
  }
  return value.trim() || null;
}

function launchNumber(value: unknown): number | null {
  if (value === null) {
    return null;
  }
  return parseRecordId(value);
}

export function parseEntryPoints(value: unknown): Omit<RomEntryPointData, 'id' | 'romId'>[] {
  if (!Array.isArray(value) || value.length > 1000) {
    throw new Error('Invalid entry points.');
  }
  return Array.from(value, (item) => {
    if (!isRecord(item)) {
      throw new Error('Invalid entry point.');
    }
    return { relativePath: launchPath(item.relativePath), label: launchLabel(item.label) };
  });
}

export function parseDisks(value: unknown): Omit<RomDiskData, 'id' | 'romId'>[] {
  if (!Array.isArray(value) || value.length > 1000) {
    throw new Error('Invalid disks.');
  }
  return Array.from(value, (item) => {
    if (!isRecord(item)) {
      throw new Error('Invalid disk.');
    }
    return {
      relativePath: launchPath(item.relativePath),
      label: launchLabel(item.label),
      number: launchNumber(item.number),
      side: launchLabel(item.side),
      order: launchNumber(item.order)
    };
  });
}
