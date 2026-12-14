/** Stable system identifiers used by the catalogue and plugin mappings. */
export function isSystemId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[a-z0-9][a-z0-9-]{0,63}$/.test(value) &&
    value !== 'constructor' &&
    value !== 'prototype'
  );
}
