import path from 'node:path';
import type { CollectionDat } from '../../../domain/model/dat-catalogue';
import type { DatEntryDefinition } from '../../../domain/model/dat-entry';
import type { DatGameDefinition } from '../../../domain/model/dat-game';
import type { Fingerprint, FingerprintAlgorithm } from '../../../domain/model/fingerprint';
import { normalizeDat } from '../../../domain/services/dat-definition';
import { LogiqxReader, type DatVisitor } from './logiqx-reader';

interface MutableCatalogue {
  name: string;
  games: DatGameDefinition[];
}

/** Preserve each explicit game, its parent and all expected entries, even if a dump is unknown. */
export class CollectionDatReader {
  constructor(private readonly reader = new LogiqxReader()) {}

  public async read(filename: string, signal?: AbortSignal): Promise<CollectionDat> {
    const catalogue: MutableCatalogue = {
      name: path.basename(filename).trim().slice(0, 250) || 'Imported DAT',
      games: []
    };
    await this.reader.read(filename, this.visitor(catalogue), signal);
    return normalizeDat(catalogue);
  }

  public parse(xml: string): CollectionDat {
    const catalogue: MutableCatalogue = { name: 'Imported DAT', games: [] };
    this.reader.parse(xml, this.visitor(catalogue));
    return normalizeDat(catalogue);
  }

  private visitor(catalogue: MutableCatalogue): DatVisitor {
    return {
      name: (name) => {
        catalogue.name = name;
      },
      game: (attributes) => {
        const entries: DatEntryDefinition[] = [];
        catalogue.games.push({ name: attributes.name ?? '', parent: attributes.cloneof || null, entries });
        return (kind, fields) => {
          const fingerprints: Fingerprint[] = [];
          if (fields.status?.toLowerCase() !== 'nodump') {
            const algorithms: readonly [FingerprintAlgorithm, string][] =
              kind === 'disk'
                ? [['chd_sha1', 'sha1']]
                : [
                    ['crc32', 'crc'],
                    ['md5', 'md5'],
                    ['sha1', 'sha1']
                  ];
            for (const [algorithm, attribute] of algorithms) {
              if (fields[attribute]) {
                fingerprints.push({ algorithm, hash: fields[attribute] });
              }
            }
          }
          entries.push({ filename: fields.name ?? '', fingerprints });
        };
      }
    };
  }
}
