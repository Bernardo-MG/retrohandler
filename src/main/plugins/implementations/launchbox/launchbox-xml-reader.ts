import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { LaunchBoxGame } from '../../../contracts/persistence';
import { throwIfCancelled } from '../../../utils/cancellation';
import { LaunchBoxGameParser } from './launchbox-game-parser';

export const MAX_LAUNCHBOX_XML_BYTES = 750 * 1024 * 1024;

/** Opens a bounded stream of records. This reader never touches the repository. */
export class LaunchBoxXmlReader {
  public async open(file: string, signal?: AbortSignal): Promise<AsyncIterable<LaunchBoxGame>> {
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_LAUNCHBOX_XML_BYTES) {
      throw new Error('LaunchBox XML is too large or unavailable.');
    }
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
    return this.readRecords(file, signal);
  }

  private async *readRecords(file: string, signal?: AbortSignal): AsyncGenerator<LaunchBoxGame> {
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
