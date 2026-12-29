import type { QueryExecutor } from '../../components/sqlite';
import type { DatGameComparisonInput } from '../../../domain/model/dat-definition';
import type { ContentMatch } from '../../../domain/services/inspection-evidence';
import type { InspectionTarget } from '../../../domain/repositories/rom';
import type { RomContentComparisonInput } from '../../../domain/services/inspection-evidence';
import type { FingerprintData, FingerprintAlgorithm } from '../../../domain/model/fingerprint';
import { RomContent } from '../../../domain/model/rom-content';
import { DatGame } from '../../../domain/model/dat-game';
import { DatEntry } from '../../../domain/model/dat-entry';
import type { IdentificationReader } from '../../identification/identification-reader';

import type { DatGameQuery, DatGameRecord, DatGameDetails } from '../../../contracts/dat-browse';
import type { LibraryPage } from '../../../contracts/library/library-browse';
import type { RomData } from '../../../domain/model/rom';

interface DigestRow {
  algorithm: FingerprintAlgorithm | null;
  hash: string | null;
}

type ContentRow = Omit<RomContentComparisonInput, 'fingerprints'> & DigestRow;

type DefinitionRow = Omit<DatGameComparisonInput, 'id' | 'entries'> &
  DigestRow & {
    gameId: number;
    entryId: number | null;
    filename: string | null;
  };

/** Read projections for inspection and identification. */
export class SqliteIdentificationReader implements IdentificationReader {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public descriptorEvidence(romId: string): boolean | null {
    const row = this.executor.findOne<{ known: number | null }>('identification.descriptorEvidence', romId);
    return row?.known == null ? null : row.known === 1;
  }

  public contentsForRom(romId: string): RomContentComparisonInput[] {
    return this.readContents('contentsForRom', romId);
  }

  public contentsForRoms(ids: readonly string[]): RomContentComparisonInput[] {
    return this.readContents('contentsForRoms', JSON.stringify(ids));
  }

  public targetsForRoms(ids: readonly string[]): InspectionTarget[] {
    return this.executor.findAll<InspectionTarget>('identification.targetsForRoms', JSON.stringify(ids));
  }

  public matchesForRoms(ids: readonly string[]): ContentMatch[] {
    return this.executor.findAll<ContentMatch>('identification.matchesForRoms', JSON.stringify(ids));
  }

  public descriptorEvidenceForRoms(ids: readonly string[]): Map<string, boolean> {
    return new Map(
      this.executor
        .findAll<{
          id: string;
          known: number | null;
        }>('identification.descriptorEvidenceForRoms', JSON.stringify(ids))
        .map(({ id, known }) => [id, known === 1])
    );
  }

  public definitionsForGames(ids: readonly number[]): DatGameComparisonInput[] {
    return this.definitions('gameIdsScope', JSON.stringify(ids));
  }

  private readContents(
    query: 'contentsForRom' | 'contentsForRoms',
    value: string
  ): RomContentComparisonInput[] {
    const contents = new Map<
      number,
      Omit<RomContentComparisonInput, 'fingerprints'> & { fingerprints: FingerprintData[] }
    >();
    for (const row of this.executor.findAll<ContentRow>(`identification.${query}`, value)) {
      let content = contents.get(row.id);
      if (!content) {
        const { id, fileId, filename, entryPath, bytes } = row;
        content = { id, fileId, filename, entryPath, bytes, fingerprints: [] };
        contents.set(id, content);
      }
      if (row.algorithm !== null && row.hash !== null) {
        content.fingerprints.push({ algorithm: row.algorithm, hash: row.hash });
      }
    }
    return [...contents.values()].map(({ filename, ...data }) => ({
      ...new RomContent(data).toData(),
      filename
    }));
  }

  public definitionsForCatalogue(datId: number, search: string): DatGameComparisonInput[] {
    return this.definitions('catalogueDefinitionsScope', datId, search.trim());
  }

  public definitionsForRom(romId: string): DatGameComparisonInput[] {
    return this.definitions('matchedDefinitionsScope', romId);
  }

  public findDefinitionForRom(id: number, romId: string): DatGameComparisonInput | null {
    return this.definitions('definitionScope', id, romId)[0] ?? null;
  }

  public findTarget(fileId: number): InspectionTarget | null {
    return this.executor.findOne<InspectionTarget>('identification.findTarget', fileId);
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

  public matchesForRom(romId: string): ContentMatch[] {
    return this.executor.findAll<ContentMatch>('identification.matchesForRom', romId);
  }

  public targetsForRom(romId: string): InspectionTarget[] {
    return this.executor.findAll<InspectionTarget>('identification.targetsForRom', romId);
  }

  public targetsForSystem(systemId: string): InspectionTarget[] {
    return this.executor.findAll<InspectionTarget>('identification.targetsForSystem', systemId);
  }

  // Private methods

  private definitions(
    scope:
      | 'matchedDefinitionsScope'
      | 'definitionScope'
      | 'datGameScope'
      | 'catalogueDefinitionsScope'
      | 'gameIdsScope',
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
