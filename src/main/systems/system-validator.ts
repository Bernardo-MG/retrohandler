import { isSystemId } from '../../domain/model/system-identity';
import type { SystemCatalogueDefinition, SystemDefinition } from '../../contracts/systems';

const EXTENSION = /^\.[a-z0-9]{1,16}$/;
const FORBIDDEN_KEYS = new Set(['constructor', 'prototype', '__proto__']);

function invalid(field: string): never {
  throw new Error(`Invalid system catalogue: ${field}.`);
}

function record(value: unknown, field: string, keys?: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return invalid(field);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return invalid(field);
  }
  const result = value as Record<string, unknown>;
  if (Object.keys(result).some((key) => FORBIDDEN_KEYS.has(key) || (keys && !keys.includes(key)))) {
    return invalid(field);
  }
  return result;
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\x00-\x1f\x7f]/.test(value)) {
    return invalid(field);
  }
  return value.trim();
}

function identifier(value: unknown, field: string): string {
  if (!isSystemId(value)) {
    return invalid(field);
  }
  return value;
}

function strings(value: unknown, field: string): readonly string[] {
  if (!Array.isArray(value)) {
    return invalid(field);
  }
  return Object.freeze(Array.from(value, (item) => text(item, field)));
}

function extensions(value: unknown, field: string): readonly string[] {
  const entries = strings(value, field).map((entry) => entry.toLowerCase());
  if (entries.some((entry) => !EXTENSION.test(entry)) || new Set(entries).size !== entries.length) {
    return invalid(field);
  }
  return Object.freeze(entries);
}

function system(value: unknown): SystemDefinition {
  const raw = record(value, 'system', ['id', 'name', 'manufacturer', 'extensions', 'autoSelectEntryPoint']);
  if ('autoSelectEntryPoint' in raw && typeof raw.autoSelectEntryPoint !== 'boolean') {
    return invalid('autoSelectEntryPoint');
  }
  return Object.freeze({
    id: identifier(raw.id, 'id'),
    name: text(raw.name, 'name'),
    manufacturer: raw.manufacturer === null ? null : text(raw.manufacturer, 'manufacturer'),
    extensions: extensions(raw.extensions, 'extensions'),
    ...(typeof raw.autoSelectEntryPoint === 'boolean'
      ? { autoSelectEntryPoint: raw.autoSelectEntryPoint }
      : {})
  });
}

/** Validate untrusted data and return an independent, immutable snapshot. */
export function validateSystemCatalogue(value: unknown): SystemCatalogueDefinition {
  const raw = record(value, 'root', ['systems']);
  if (!Array.isArray(raw.systems)) {
    return invalid('systems');
  }
  const systems = Array.from(raw.systems, system);
  const ids = new Set<string>();
  for (const definition of systems) {
    if (ids.has(definition.id)) {
      return invalid(`duplicate ID ${definition.id}`);
    }
    ids.add(definition.id);
  }
  return Object.freeze({
    systems: Object.freeze(systems)
  });
}
