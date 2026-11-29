import { copyFileSync, constants, lstatSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  createLaunchBoxConfiguration,
  validateLaunchBoxMappings
} from '../metadata/launchbox/launchbox-configuration';
import {
  createLibretroConfiguration,
  validateLibretroMappings
} from '../metadata/libretro/libretro-configuration';
import {
  createRetroPieConfiguration,
  validateRetroPieMappings
} from '../export/retropie/retropie-configuration';
import { SystemCatalogue } from '../systems';
import { isMissingConfiguration, readConfiguration, writeConfiguration } from './plugin-configuration-store';

function record(value: unknown): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  ) {
    throw new Error('Invalid legacy configuration.');
  }
  return value as Record<string, unknown>;
}

function paths(root: string) {
  return {
    launchbox: path.join(root, 'plugins', 'launchbox.json'),
    libretro: path.join(root, 'plugins', 'libretro.json'),
    retropie: path.join(root, 'plugins', 'retropie.json')
  };
}

function hasLegacyMappings(system: unknown): boolean {
  return system !== null && typeof system === 'object' && Object.hasOwn(system, 'plugins');
}

/** Move the old embedded mappings once, retaining the original file as a recovery copy. */
export function migrateLegacyMappings(root: string): void {
  const file = path.join(root, 'systems.json');
  let raw: unknown;
  try {
    raw = readConfiguration(file);
  } catch {
    // The system store already handles missing and malformed catalogues.
    return;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return;
  }
  const input = record(raw);
  if (!Array.isArray(input.systems) || !input.systems.some(hasLegacyMappings)) {
    return;
  }
  const launchbox: Record<string, unknown> = Object.create(null);
  const libretro: Record<string, unknown> = Object.create(null);
  const retropie: Record<string, unknown> = Object.create(null);
  const systems = input.systems.map((value: unknown) => {
    const { plugins, ...system } = record(value);
    if (plugins !== undefined) {
      const entries = record(plugins);
      if (typeof system.id !== 'string') {
        throw new Error('Invalid legacy system ID.');
      }
      for (const [plugin, value] of Object.entries(entries)) {
        const settings = record(value);
        const field = plugin === 'launchbox' ? 'platforms' : plugin === 'libretro' ? 'platform' : 'folder';
        if (
          !['launchbox', 'libretro', 'retropie'].includes(plugin) ||
          Object.keys(settings).some((key) => key !== field)
        ) {
          throw new Error(`Unsupported legacy mapping: ${plugin}.`);
        }
        if (Object.hasOwn(settings, field)) {
          const target = plugin === 'launchbox' ? launchbox : plugin === 'libretro' ? libretro : retropie;
          target[system.id] = settings[field];
        }
      }
    }
    return system;
  });
  const catalogue = new SystemCatalogue({ ...input, systems }).snapshot();
  const destinations = paths(root);
  const mappings = [
    [destinations.launchbox, validateLaunchBoxMappings(launchbox)],
    [destinations.libretro, validateLibretroMappings(libretro)],
    [destinations.retropie, validateRetroPieMappings(retropie)]
  ] as const;
  // Check all conflicts before writing any file. Equal data is safe to reuse on retry.
  const pending = mappings.filter(([target, value]) => {
    try {
      if (!isDeepStrictEqual(readConfiguration(target), JSON.parse(JSON.stringify(value)))) {
        throw new Error(`Existing plugin configuration conflicts with migration: ${target}`);
      }
      return false;
    } catch (error) {
      if (!isMissingConfiguration(error)) {
        throw error;
      }
      return true;
    }
  });
  const backup = `${file}.pre-plugins.bak`;
  try {
    copyFileSync(file, backup, constants.COPYFILE_EXCL);
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
      !lstatSync(backup).isFile() ||
      !isDeepStrictEqual(readConfiguration(backup), raw)
    ) {
      throw error;
    }
  }
  for (const [target, value] of pending) {
    writeConfiguration(target, value);
  }
  // Publish the clean catalogue last, so an interrupted migration can be retried.
  writeConfiguration(file, catalogue);
}

export function createBuiltinConfigurations(root: string) {
  const files = paths(root);
  return {
    launchbox: createLaunchBoxConfiguration(files.launchbox),
    libretro: createLibretroConfiguration(files.libretro),
    retropie: createRetroPieConfiguration(files.retropie)
  };
}
