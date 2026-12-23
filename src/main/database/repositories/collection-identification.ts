import type { QueryExecutor } from '../../components/sqlite';
import {
  type DatCatalogueDefinition,
  type DatGameComparisonInput,
  normalizeDat
} from '../../../domain/services/dat-definition';
import type { DatCatalogueReceipt } from '../../../contracts/collection-identification';
import type { ContentMatch } from '../../../domain/model/dat-match';
import { RomFile, type FileInspection } from '../../../domain/model/rom-file';
import {
  type InspectionTarget,
  type RomContentComparisonInput,
  sameInspectionTarget
} from '../../../domain/services/inspection-evidence';
import type { FingerprintData, FingerprintAlgorithm } from '../../../domain/model/fingerprint';
import { RomContent } from '../../../domain/model/rom-content';
import { DatGame } from '../../../domain/model/dat-game';
import { DatEntry } from '../../../domain/model/dat-entry';
import type { CollectionIdentificationRepository } from '../../contracts/collection-identification';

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

/** The match relation is maintained in the transactions that change either side. */
export class SqliteCollectionIdentificationRepository implements CollectionIdentificationRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public importDat(input: DatCatalogueDefinition, replaceExisting: boolean): DatCatalogueReceipt | null {
    const dat = normalizeDat(input);
    return this.executor.transaction(() => {
      const previous = this.executor.findOne<{ id: number }>(
        'collection-identification.findDatSet',
        dat.name
      );
      if (previous && !replaceExisting) {
        return null;
      }
      const id = previous?.id ?? this.insert('insertDatSet', dat.name);
      if (previous) {
        this.executor.execute('collection-identification.deleteDatGames', id);
      }
      const ids = new Map<string, number>();
      let entries = 0;
      for (const game of dat.games) {
        const gameId = this.insert('insertDatGame', id, game.name);
        ids.set(game.name, gameId);
        for (const entry of game.entries) {
          const entryId = this.insert('insertDatEntry', gameId, entry.filename);
          for (const { algorithm, hash } of entry.fingerprints) {
            this.executor.execute('collection-identification.insertDatFingerprint', entryId, algorithm, hash);
          }
          entries++;
        }
      }
      for (const game of dat.games) {
        if (game.parent !== null) {
          this.executor.execute(
            'collection-identification.updateDatParent',
            ids.get(game.parent),
            ids.get(game.name)
          );
        }
      }
      this.refreshMatches('matchDatScope', id);
      return { id, name: dat.name, games: dat.games.length, entries };
    });
  }

  public removeDat(id: number): boolean {
    return this.executor.transaction(
      () => this.executor.execute('collection-identification.removeDat', id) > 0
    );
  }

  public listDats(): DatCatalogueReceipt[] {
    return this.executor.findAll<DatCatalogueReceipt>('collection-identification.listDats');
  }

  public targetsForSystem(systemId: string): InspectionTarget[] {
    return this.executor.findAll<InspectionTarget>('collection-identification.targetsForSystem', systemId);
  }

  public targetsForRom(romId: string): InspectionTarget[] {
    return this.executor.findAll<InspectionTarget>('collection-identification.targetsForRom', romId);
  }

  public findTarget(fileId: number): InspectionTarget | null {
    return this.executor.findOne<InspectionTarget>('collection-identification.findTarget', fileId);
  }

  public saveInspection(target: InspectionTarget, input: FileInspection): void {
    const file = new RomFile(target);
    const inspection = file.inspect(input);
    const updated = file.toData();
    this.executor.transaction(() => {
      const current = this.findTarget(target.id);
      if (!current || !sameInspectionTarget(current, target)) {
        throw new Error('Registered physical file changed during inspection.');
      }
      this.executor.execute('collection-identification.deleteContents', target.id);
      for (const content of inspection.contents) {
        const id = this.insert('insertContent', target.id, content.entryPath, content.bytes);
        for (const { algorithm, hash } of content.fingerprints) {
          this.executor.execute('collection-identification.insertFingerprint', id, algorithm, hash);
        }
      }
      this.executor.execute(
        'collection-identification.updateInspection',
        updated.bytes,
        updated.modifiedAt,
        updated.inspectionStatus,
        target.id
      );
      this.refreshMatches('matchFileScope', target.id);
    });
  }

  public contentsForRom(romId: string): RomContentComparisonInput[] {
    const contents = new Map<
      number,
      Omit<RomContentComparisonInput, 'fingerprints'> & { fingerprints: FingerprintData[] }
    >();
    for (const row of this.executor.findAll<ContentRow>('collection-identification.contentsForRom', romId)) {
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

  public matchesForRom(romId: string): ContentMatch[] {
    return this.executor.findAll<ContentMatch>('collection-identification.matchesForRom', romId);
  }

  public definitionsForRom(romId: string): DatGameComparisonInput[] {
    return this.definitions('matchedDefinitionsScope', romId);
  }

  public findDefinition(id: number): DatGameComparisonInput | null {
    return this.definitions('definitionScope', id)[0] ?? null;
  }

  private insert(name: string, ...params: unknown[]): number {
    return this.executor.findRequired<{ id: number }>(`collection-identification.${name}`, ...params).id;
  }

  private refreshMatches(scope: 'matchFileScope' | 'matchDatScope', id: number): void {
    const sql = this.executor.queries.render('collection-identification.refreshMatches', {
      scope: this.executor.queries.sql(`collection-identification.${scope}`)
    });
    this.executor.execute({ sql }, id);
  }

  private definitions(
    scope: 'matchedDefinitionsScope' | 'definitionScope',
    value: string | number
  ): DatGameComparisonInput[] {
    const sql = this.executor.queries.render('collection-identification.definitions', {
      scope: this.executor.queries.sql(`collection-identification.${scope}`)
    });
    const games = new Map<number, DatGameComparisonInput>();
    const entries = new Map<number, { id: number; filename: string; fingerprints: FingerprintData[] }>();
    for (const row of this.executor.findAll<DefinitionRow>({ sql }, value)) {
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
