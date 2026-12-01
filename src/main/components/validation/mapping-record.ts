export function mappingRecord<T>(
  value: unknown,
  validate: (value: unknown) => T
): Readonly<Record<string, T>> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  ) {
    throw new Error('Invalid system mappings.');
  }
  const result: Record<string, T> = Object.create(null);
  for (const [id, entry] of Object.entries(value)) {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || ['constructor', 'prototype', '__proto__'].includes(id)) {
      throw new Error('Invalid mapping system ID.');
    }
    result[id] = validate(entry);
  }
  return Object.freeze(result);
}
