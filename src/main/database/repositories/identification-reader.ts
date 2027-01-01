import type { QueryExecutor } from '../../components/sqlite';
import type { DatGameComparisonInput } from '../../../domain/model/dat-definition';
import type { FingerprintData, FingerprintAlgorithm } from '../../../domain/model/fingerprint';
import { DatGame } from '../../../domain/model/dat-game';
import { DatEntry } from '../../../domain/model/dat-entry';
import { normalizeDatMetadata } from '../../../domain/model/dat-catalogue';
import type { IdentificationReader } from '../../identification/identification-reader';

import type { DatGameQuery, DatGameRecord, DatGameDetails } from '../../../contracts/dat-browse';
import type { LibraryPage } from '../../../contracts/library/library-browse';
import type { RomData } from '../../../domain/model/rom';

interface DigestRow {
  algorithm: FingerprintAlgorithm | null;
  hash: string | null;
}

type DefinitionRow = Omit<DatGameComparisonInput, 'id' | 'entries' | 'metadata'> &
  DigestRow & {
    gameId: number;
    metadataJson: string | null;
    entryId: number | null;
    filename: string | null;
  };

/** Read projections for inspection and identification. */
export class SqliteIdentificationReader implements IdentificationReader {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public definitionsForGames(ids: readonly number[]): DatGameComparisonInput[] {
    return this.definitions('gameIdsScope', JSON.stringify(ids));
  }

  public definitionsForCatalogue(datId: number, search: string): DatGameComparisonInput[] {
    return this.definitions('catalogueDefinitionsScope', datId, search.trim());
  }

  public findDefinitionForRom(id: number, romId: string): DatGameComparisonInput | null {
    return this.definitions('definitionScope', id, romId)[0] ?? null;
  }

  public getDatGame(id: number): Omit<DatGameDetails, 'recordedCoverage'> | null {
    const definition = this.definitions('datGameScope', id)[0];
    return definition
      ? {
          definition,
          matchingRoms: this.executor.findAll<RomData>('identification.matchingRomsForDatGame', id)
        }
      : null;
  }

  public queryDatGames(query: DatGameQuery): LibraryPage<Omit<DatGameRecord, 'recordedCoverage'>> {
    const search = query.search.trim();
    const params = [query.datId, search];
    return {
      items: this.executor.findAll<Omit<DatGameRecord, 'recordedCoverage'>>(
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
    scope: 'definitionScope' | 'datGameScope' | 'catalogueDefinitionsScope' | 'gameIdsScope',
    ...values: (string | number)[]
  ): DatGameComparisonInput[] {
    const sql = this.executor.queries.render('identification.definitions', {
      scope: this.executor.queries.sql(`identification.${scope}`)
    });
    const games = new Map<number, DatGameComparisonInput>();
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
