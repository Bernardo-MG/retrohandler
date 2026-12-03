import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { LaunchBoxGame } from '../../../contracts/persistence';
import { XmlRecordBuffer } from '../../../components/xml/xml-record-buffer';
import { throwIfCancelled } from '../../../utils/cancellation';
import { LaunchBoxGameParser } from './launchbox-game-parser';

export const MAX_LAUNCHBOX_XML_BYTES = 750 * 1024 * 1024;
const MAX_GAME_BYTES = 256 * 1024;

/** Opens a bounded stream of records. This reader never touches the repository. */
export class LaunchBoxXmlReader {
  private readonly parser = new LaunchBoxGameParser();

  public async open(file: string, signal?: AbortSignal): Promise<AsyncIterable<LaunchBoxGame>> {
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX_LAUNCHBOX_XML_BYTES) {
      throw new Error('LaunchBox XML is too large or unavailable.');
    }
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
    return this.readRecords(file, signal);
  }

  private async *readRecords(file: string, signal?: AbortSignal): AsyncGenerator<LaunchBoxGame> {
    const records = new XmlRecordBuffer('Game', MAX_GAME_BYTES);
    const stream = createReadStream(file, { encoding: 'utf8', highWaterMark: 64 * 1024, signal });
    // Also bound the raw stream in case the input file grows after stat().
    let totalBytes = 0;
    for await (const chunk of stream) {
      throwIfCancelled(signal, 'LaunchBox import cancelled.');
      totalBytes += Buffer.byteLength(chunk, 'utf8');
      if (totalBytes > MAX_LAUNCHBOX_XML_BYTES) {
        throw new Error('LaunchBox XML is too large or unavailable.');
      }
      for (const node of records.consume(chunk)) {
        const game = this.parser.parse(node);
        if (game) {
          yield game;
        }
      }
    }
    records.assertComplete();
    throwIfCancelled(signal, 'LaunchBox import cancelled.');
  }
}
