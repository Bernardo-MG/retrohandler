import path from 'node:path';
import { isRegistryId } from '../components/registry';
import type {
  AppSettings,
  AppearancePreferences,
  LibraryPreferences,
  SettingsPatch,
  WindowBounds,
  WindowPreferences
} from '../../shared';
import { isSystemId } from '../../contracts/system-id';
import { isExportFolderMapping } from '../../contracts/plugins/export';
import type { ExportPreferences, MetadataPreferences } from '../../contracts/settings';

const SECTIONS = ['library', 'export', 'metadata', 'appearance'] as const;
const invalid = (): never => {
  throw new Error('Invalid application settings.');
};

function record(value: unknown, keys?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return invalid();
  }
  const obj = value as Record<string, unknown>;
  if (Object.getPrototypeOf(obj) !== Object.prototype && Object.getPrototypeOf(obj) !== null) {
    return invalid();
  }
  if (
    keys &&
    (Object.keys(obj).length !== keys.length ||
      keys.some((k) => !Object.prototype.hasOwnProperty.call(obj, k)))
  ) {
    return invalid();
  }
  return obj;
}
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x1f]/.test(value)) {
    return invalid();
  }
  return value;
}
function bool(value: unknown): boolean {
  return typeof value === 'boolean' ? value : invalid();
}
function oneOf<const T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== 'string' || !choices.includes(value as T)) {
    return invalid();
  }
  return value as T;
}
function absolute(value: unknown, allowEmpty = false): string {
  const name = text(value, 4096);
  if (!(allowEmpty && !name) && !path.isAbsolute(name)) {
    return invalid();
  }
  return name;
}
function library(value: unknown): LibraryPreferences {
  const v = record(value, ['selected', 'search', 'systemId', 'sort', 'descending', 'identification', 'view']);
  return {
    selected: v.selected === null ? null : absolute(v.selected),
    search: text(v.search, 256),
    systemId: v.systemId === null || isSystemId(v.systemId) ? v.systemId : invalid(),
    sort: oneOf(v.sort, ['name', 'system', 'bytes']),
    descending: bool(v.descending),
    identification:
      v.identification === null
        ? null
        : oneOf(v.identification, [
            'pending',
            'verified',
            'probable',
            'ambiguous',
            'unknown',
            'unsupported',
            'error'
          ]),
    view: oneOf(v.view, ['list', 'grid'])
  };
}
function exportPreferences(value: unknown): ExportPreferences {
  const v = record(value);
  const expected = ['destination', 'includeArtwork', 'overrides'];
  if (Object.hasOwn(v, 'exporterId')) {
    expected.push('exporterId');
  }
  record(v, expected);
  if (Object.hasOwn(v, 'exporterId') && !isRegistryId(v.exporterId)) {
    return invalid();
  }
  const raw = record(v.overrides);
  const overrides: Record<string, string> = {};
  if (Object.keys(raw).length > 1000) {
    return invalid();
  }
  for (const [key, val] of Object.entries(raw)) {
    if (
      !isSystemId(key) ||
      !isExportFolderMapping(val)
    ) {
      return invalid();
    }
    overrides[key] = val;
  }
  return {
    destination: absolute(v.destination, true),
    includeArtwork: bool(v.includeArtwork),
    overrides,
    ...(typeof v.exporterId === 'string' ? { exporterId: v.exporterId } : {})
  };
}
function metadata(value: unknown): MetadataPreferences {
  const v = record(value, ['startWith', 'artwork']);
  if (!isRegistryId(v.startWith) || !isRegistryId(v.artwork)) {
    return invalid();
  }
  return { startWith: v.startWith, artwork: v.artwork };
}
function appearance(value: unknown): AppearancePreferences {
  const v = record(value, ['theme']);
  return { theme: oneOf(v.theme, ['dark', 'light', 'system']) };
}
function integer(value: unknown, min: number, max: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
    ? value
    : invalid();
}
export function validateWindowPreferences(value: unknown): WindowPreferences {
  const v = record(value, ['bounds', 'maximized']);
  let bounds: WindowBounds | null = null;
  if (v.bounds !== null) {
    const b = record(v.bounds, ['x', 'y', 'width', 'height']);
    bounds = {
      x: integer(b.x, -100000, 100000),
      y: integer(b.y, -100000, 100000),
      width: integer(b.width, 1, 32768),
      height: integer(b.height, 1, 32768)
    };
  }
  return { bounds, maximized: bool(v.maximized) };
}
export function validateSettings(value: unknown): AppSettings {
  const v = record(value, ['version', ...SECTIONS, 'window']);
  if (v.version !== 1) {
    throw new Error('Unsupported application settings version.');
  }
  return {
    version: 1,
    library: library(v.library),
    export: exportPreferences(v.export),
    metadata: metadata(v.metadata),
    appearance: appearance(v.appearance),
    window: validateWindowPreferences(v.window)
  };
}
export function validateSettingsPatch(value: unknown): SettingsPatch {
  const v = record(value);
  const keys = Object.keys(v);
  if (!keys.length || keys.some((k) => !SECTIONS.some((section) => section === k))) {
    return invalid();
  }
  const result: SettingsPatch = {};
  if ('library' in v) {
    result.library = library(v.library);
  }
  if ('export' in v) {
    result.export = exportPreferences(v.export);
  }
  if ('metadata' in v) {
    result.metadata = metadata(v.metadata);
  }
  if ('appearance' in v) {
    result.appearance = appearance(v.appearance);
  }
  return result;
}
