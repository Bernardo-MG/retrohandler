/** Raw segment to be encoded exactly once by the HTTP consumer. */
export function isSafeUrlPathSegment(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value !== '.' &&
    value !== '..' &&
    !/[/\\%\x00-\x1f]/.test(value)
  );
}
