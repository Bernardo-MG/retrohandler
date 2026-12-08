import type { FileHandle } from 'node:fs/promises';

/** Read at most a caller-bounded number of bytes at an explicit offset. */
export async function readAtMost(handle: FileHandle, length: number, offset: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let received = 0;
  while (received < length) {
    const { bytesRead } = await handle.read(buffer, received, length - received, offset + received);
    if (!bytesRead) {
      break;
    }
    received += bytesRead;
  }
  return buffer.subarray(0, received);
}

/** Read a caller-bounded region at an explicit offset, rejecting premature EOF. */
export async function readExactly(
  handle: FileHandle,
  length: number,
  offset: number,
  errorMessage: string
): Promise<Buffer> {
  const bytes = await readAtMost(handle, length, offset);
  if (bytes.length !== length) {
    throw new Error(errorMessage);
  }
  return bytes;
}
