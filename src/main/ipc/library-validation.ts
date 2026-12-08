import type { BulkSystemSelection, LibraryQuery } from '../../shared';
import { isSystemId } from '../../contracts/system-id';
import type { RomTarget } from '../../contracts/library';
import { isOneOf, isRecord, isText } from './validation';

const IDENTIFICATION_STATUSES = [
  'pending',
  'verified',
  'probable',
  'ambiguous',
  'unknown',
  'unsupported',
  'error'
] as const;
const SORTS = ['name', 'system', 'bytes'] as const;

function isNullableText(value: unknown, limit: number): value is string | null {
  return value === null || isText(value, limit);
}

type LibraryFilter = Pick<LibraryQuery, 'source' | 'search' | 'systemId' | 'identification'>;

function isFilter(value: unknown): value is Record<string, unknown> & LibraryFilter {
  if (!isRecord(value)) {
    return false;
  }
  return (
    isNullableText(value.source, 4096) &&
    isText(value.search, 256) &&
    (value.systemId === null || isSystemId(value.systemId)) &&
    (value.identification === undefined ||
      value.identification === null ||
      isOneOf(value.identification, IDENTIFICATION_STATUSES))
  );
}

export function parseLibraryQuery(value: unknown): LibraryQuery {
  if (
    !isRecord(value) ||
    !isFilter(value) ||
    !isOneOf(value.sort, SORTS) ||
    typeof value.descending !== 'boolean' ||
    !isIntegerInRange(value.offset, 0, Number.MAX_SAFE_INTEGER) ||
    !isIntegerInRange(value.limit, 1, 200)
  ) {
    throw new Error('Invalid library query.');
  }
  return {
    source: value.source,
    search: value.search,
    systemId: value.systemId,
    identification: value.identification,
    sort: value.sort,
    descending: value.descending,
    offset: value.offset,
    limit: value.limit
  };
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isTarget(value: unknown): value is RomTarget {
  return isRecord(value) && isText(value.romId, 128) && value.romId.length > 0 && !value.romId.includes('\0');
}

function parseTargets(values: unknown[]): RomTarget[] {
  if (values.length > 5000) {
    throw new Error('Too many selected ROMs.');
  }
  const targets: RomTarget[] = [];
  for (const value of values) {
    if (!isTarget(value)) {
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
    if (value.scope === 'filtered' && isFilter(value.filter)) {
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
