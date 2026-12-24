/** Stable ROM identity accepted by the domain and application operations. */
export function isRomId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && !value.includes('\0');
}
