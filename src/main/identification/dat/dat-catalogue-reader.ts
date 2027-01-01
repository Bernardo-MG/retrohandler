import path from 'node:path';
import {
  type DatCatalogueDefinition,
  type DatEntryDefinition,
  type DatGameDefinition,
  DatCatalogue
} from '../../../domain/model/dat-catalogue';
import type { FingerprintData, FingerprintAlgorithm } from '../../../domain/model/fingerprint';
import { LogiqxReader, type DatVisitor } from './logiqx-reader';

interface MutableCatalogue {
  name: string;
  games: DatGameDefinition[];
}

/** Preserve each explicit game, its parent and all expected entries, even if a dump is unknown. */
export class DatCatalogueReader {

  constructor(private readonly reader = new LogiqxReader()) {}

  // Public methods

  public parse(xml: string): DatCatalogueDefinition {
    const catalogue: MutableCatalogue = { name: 'Imported DAT', games: [] };
    this.reader.parse(xml, this.visitor(catalogue));
    return DatCatalogue.normalize(catalogue);
  }

  public async read(filename: string, signal?: AbortSignal): Promise<DatCatalogueDefinition> {
    const catalogue: MutableCatalogue = {
      name: path.basename(filename).trim().slice(0, 250) || 'Imported DAT',
      games: []
    };
    await this.reader.read(filename, this.visitor(catalogue), signal);
    return DatCatalogue.normalize(catalogue);
  }

  // Private methods

  private visitor(catalogue: MutableCatalogue): DatVisitor {
    return {
      name: (name) => {
        catalogue.name = name;
      },
      game: (attributes) => {
        const entries: DatEntryDefinition[] = [];
        const metadata: Record<string, string> = {};
        const conflicts = new Set<string>();
        catalogue.games.push({
          name: attributes.name ?? '',
          parent: attributes.cloneof || null,
          entries,
          metadata
        });
        return {
          metadata: (tag, text) => {
            const value = text.trim();
            if (!value || conflicts.has(tag)) {
              return;
            }
            if (metadata[tag] !== undefined && metadata[tag] !== value) {
              delete metadata[tag];
              conflicts.add(tag);
            } else {
              metadata[tag] = value;
            }
          },
          entry: (kind, fields) => {
            const fingerprints: FingerprintData[] = [];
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
          }
        };
      }
    };
  }

}
