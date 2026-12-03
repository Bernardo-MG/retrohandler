/** Provider-owned metadata record identifiers are opaque, not necessarily numeric. */
export function isProviderRecordId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 && !!value.trim() && !/[\x00-\x1f\x7f]/.test(value);
}
