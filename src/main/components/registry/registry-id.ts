/** Syntax of stable registry keys; registration and lookup are separate concerns. */
export function isRegistryId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
}
