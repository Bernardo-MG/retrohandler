import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { throwIfCancelled } from '../../../utils/cancellation';
import type { LaunchBoxGame } from './launchbox-repository';
import { LaunchBoxGameParser } from './launchbox-game-parser';

export const MAX_LAUNCHBOX_XML_BYTES = 750 * 1024 * 1024;

/** Reads bounded XML streams without coupling the parser to the filesystem. */
export class LaunchBoxGameReader {
  public async *read(file: string, signal: AbortSignal): AsyncGenerator<LaunchBoxGame> {
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_LAUNCHBOX_XML_BYTES) {
      throw new Error('LaunchBox XML is too large or unavailable.');
    }
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
    const records = new LaunchBoxGameParser();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const stream = createReadStream(file, { highWaterMark: 64 * 1024, signal });
    // Also bound the raw stream in case the input file grows after stat().
    let totalBytes = 0;
    for await (const chunk of stream) {
      throwIfCancelled(signal, 'LaunchBox import cancelled.');
      totalBytes += chunk.length;
      if (totalBytes > MAX_LAUNCHBOX_XML_BYTES) {
        throw new Error('LaunchBox XML is too large or unavailable.');
      }
      yield* records.write(decoder.decode(chunk, { stream: true }));
    }
    yield* records.write(decoder.decode());
    records.finish();
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
  }
}
