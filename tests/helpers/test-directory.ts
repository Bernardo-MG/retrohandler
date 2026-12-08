import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

export async function withTestDirectory<T>(
  prefix: string,
  run: (root: string) => T | Promise<T>
): Promise<T> {
  const folder = await mkdtemp(path.join(tmpdir(), prefix));
  try {
    return await run(await realpath(folder));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
