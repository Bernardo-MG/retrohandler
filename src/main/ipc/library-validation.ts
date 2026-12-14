import type { BulkSystemSelection, LibraryQuery } from '../../shared';
import { isSystemId } from '../../contracts/system-id';
import { isLibraryFilter, isRomTarget, LIBRARY_SORTS, type RomTarget } from '../../contracts/library';
import { isIntegerInRange, isOneOf, isRecord, isText } from '../../contracts/validation';

export function parseLibraryQuery(value: unknown): LibraryQuery {
  if (
    !isLibraryFilter(value) ||
    !isOneOf(value.sort, LIBRARY_SORTS) ||
    typeof value.descending !== 'boolean' ||
    !isIntegerInRange(value.offset, 0, Number.MAX_SAFE_INTEGER) ||
    !isIntegerInRange(value.limit, 1, 200)
  ) {
    throw new Error('Invalid library query.');
  }
  return {
    search: value.search,
    systemId: value.systemId,
    identification: value.identification,
    sort: value.sort,
    descending: value.descending,
    offset: value.offset,
    limit: value.limit
  };
}

function parseTargets(values: unknown[]): RomTarget[] {
  if (values.length > 5000) {
    throw new Error('Too many selected ROMs.');
  }
  const targets: RomTarget[] = [];
  for (const value of values) {
    if (!isRomTarget(value)) {
      throw new Error('Invalid bulk selection.');
    }
    targets.push({ romId: value.romId });
  }
  return targets;
}

export function parseBulkSelection(value: unknown): BulkSystemSelection {
  if (isRecord(value)) {
    if (value.scope === 'selected' && Array.isArray(value.targets)) {
      return { scope: 'selected', targets: parseTargets(value.targets) };
    }
    if (value.scope === 'filtered' && isLibraryFilter(value.filter)) {
      return { scope: 'filtered', filter: value.filter };
    }
  }
  throw new Error('Invalid bulk selection.');
}

export function parseSystemOverride(value: unknown): string | null {
  if (value === null || isSystemId(value)) {
    return value;
  }
  throw new Error('Invalid system.');
}

export function parseRomSource(value: unknown): string {
  if (!isText(value, 4096)) {
    throw new Error('Invalid ROM source.');
  }
  return value;
}
