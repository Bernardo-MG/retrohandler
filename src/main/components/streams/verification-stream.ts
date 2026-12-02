import { Transform } from 'node:stream';

/** Validate streamed bytes without changing them or implementing a stream subclass. */
export function verificationStream(accept: (chunk: Buffer) => void, complete?: () => void): Transform {
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      try {
        accept(chunk);
      } catch (error) {
        callback(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      callback(null, chunk);
    },
    flush(callback) {
      try {
        complete?.();
      } catch (error) {
        callback(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      callback();
    }
  });
}
