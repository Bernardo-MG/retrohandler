import type { QueryExecutor } from '../../components/sqlite';
import type { DatDefinitionDetails } from '../../../contracts/dat-browse';
import type { FingerprintData, FingerprintAlgorithm } from '../../../domain/model/fingerprint';
import { DatGame } from '../../../domain/model/dat-game';
import { DatEntry } from '../../../domain/model/dat-entry';
import { normalizeDatMetadata } from '../../../domain/model/dat-catalogue';
import type { IdentificationReader } from '../../identification/identification-reader';

import type { DatGameQuery, DatGameRecord, DatGameDetails, DatCoverage } from '../../../contracts/dat-browse';
import type { LibraryPage } from '../../../contracts/library/library-browse';
import type { RomData } from '../../../domain/model/rom';

interface DigestRow {
  algorithm: FingerprintAlgorithm | null;
  hash: string | null;
}

type DefinitionRow = Omit<DatDefinitionDetails, 'id' | 'entries' | 'metadata'> &
  DigestRow & {
    gameId: number;
    metadataJson: string | null;
    entryId: number | null;
    filename: string | null;
  };

/** Read DAT definitions and recorded catalogue coverage. */
export class SqliteIdentificationReader implements IdentificationReader {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public definitionsForGames(ids: readonly number[]): DatDefinitionDetails[] {
    return this.definitions('gameIdsScope', JSON.stringify(ids));
  }

  public namesForGames(ids: readonly number[]): { id: number; name: string }[] {
    return ids.length ? this.executor.findAll('identification.gameNames', JSON.stringify(ids)) : [];
  }

  public definitionsForCatalogue(datId: number, search: string): DatDefinitionDetails[] {
    return this.definitions('catalogueDefinitionsScope', datId, search.trim());
  }

  public getDatGame(id: number): DatGameDetails | null {
    const definition = this.definitions('datGameScope', id)[0];
    if (!definition) {
      return null;
    }
    const matchingRoms = this.executor.findAll<RomData>(
      'identification.matchingRomsForDatGame',
      definition.datId,
      id
    );
    return { definition, matchingRoms, recordedCoverage: matchingRoms.length ? 'verified' : 'unmatched' };
  }

  public getDatCoverage(datId: number): DatCoverage {
    const { verified, unmatched } = this.executor.findRequired<DatCoverage>(
      'identification.datCoverage',
      datId,
      datId
    );
    return { verified, unmatched };
  }

  public queryDatGames(query: DatGameQuery): LibraryPage<DatGameRecord> {
    const search = query.search.trim();
    const params = [query.datId, query.datId, search, query.coverage ?? null];
    return {
      items: this.executor.findAll<DatGameRecord>(
        'identification.queryDatGames',
        ...params,
        query.limit,
        query.offset
      ),
      total: this.executor.findRequired<{ total: number }>('identification.countDatGames', ...params).total
    };
  }

  // Private methods

  private definitions(
    scope: 'datGameScope' | 'catalogueDefinitionsScope' | 'gameIdsScope',
    ...values: (string | number)[]
  ): DatDefinitionDetails[] {
    const sql = this.executor.queries.render('identification.definitions', {
      scope: this.executor.queries.sql(`identification.${scope}`)
    });
    const games = new Map<number, DatDefinitionDetails>();
    const entries = new Map<number, { id: number; filename: string; fingerprints: FingerprintData[] }>();
    for (const row of this.executor.findAll<DefinitionRow>({ sql }, ...values)) {
      let game = games.get(row.gameId);
      if (!game) {
        game = {
          id: row.gameId,
          datId: row.datId,
          datName: row.datName,
          name: row.name,
          parentId: row.parentId,
          ...(row.metadataJson ? { metadata: normalizeDatMetadata(JSON.parse(row.metadataJson)) } : {}),
          entries: []
        };
        games.set(row.gameId, game);
      }
      if (row.entryId !== null && row.filename !== null) {
        let entry = entries.get(row.entryId);
        if (!entry) {
          entry = { id: row.entryId, filename: row.filename, fingerprints: [] };
          entries.set(row.entryId, entry);
          game.entries.push(entry);
        }
        if (row.algorithm !== null && row.hash !== null) {
          entry.fingerprints.push({ algorithm: row.algorithm, hash: row.hash });
        }
      }
    }
    return [...games.values()].map((game) => {
      const validated = new DatGame(
        game.id,
        game.datId,
        game.name,
        game.parentId,
        game.entries.map((entry) => new DatEntry(entry.id, entry.filename, entry.fingerprints))
      );
      return {
        ...game,
        name: validated.name,
        entries: validated.entries.map((entry, index) => ({
          id: game.entries[index].id,
          filename: entry.filename,
          fingerprints: entry.fingerprints
        }))
      };
    });
  }

}
