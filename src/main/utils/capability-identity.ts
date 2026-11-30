/** Stable registry keys, shared by registration, persistence and IPC validation. */
export function isCapabilityId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
}

/** Provider-owned identifiers are opaque, not necessarily numeric. */
export function isCandidateId(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length <= 80 && !!value.trim() &&
    !/[\x00-\x1f\x7f]/.test(value)
  );
}
