/** Persisted numeric identities are positive safe integers. */
export function isNumericId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
