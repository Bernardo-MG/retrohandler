import type { QueryExecutor } from '../../components/sqlite';
import type {
  CollectionDat,
  ContentMatch,
  DatCatalogueReceipt,
  FileInspection,
  Fingerprint,
  FingerprintAlgorithm,
  InspectionTarget,
  StoredContent,
  StoredDatGame
} from '../../../contracts/collection-identification';
import type { CollectionIdentificationRepository } from '../../contracts/collection-identification';
import { archiveEntryPath } from '../../identification/collection/content-path';
import { normalizeDat } from '../../identification/collection/dat-definition';
import { normalizeFingerprints } from '../../identification/collection/fingerprints';
import { sameInspectionTarget } from '../../identification/collection/inspection-target';

interface DigestRow {
  algorithm: FingerprintAlgorithm | null;
  hash: string | null;
}

type ContentRow = Omit<StoredContent, 'fingerprints'> & DigestRow;

type DefinitionRow = Omit<StoredDatGame, 'id' | 'entries'> &
  DigestRow & {
    gameId: number;
    entryId: number | null;
    filename: string | null;
  };

/** The match relation is maintained in the transactions that change either side. */
export class SqliteCollectionIdentificationRepository implements CollectionIdentificationRepository {
  constructor(private readonly executor: QueryExecutor) {}

  public importDat(input: CollectionDat, replaceExisting: boolean): DatCatalogueReceipt | null {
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
    const inspection = this.validateInspection(input);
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
        inspection.bytes,
        inspection.modifiedAt,
        inspection.status,
        target.id
      );
      this.refreshMatches('matchFileScope', target.id);
    });
  }

  public contentsForRom(romId: string): StoredContent[] {
    const contents = new Map<number, Omit<StoredContent, 'fingerprints'> & { fingerprints: Fingerprint[] }>();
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
    return [...contents.values()];
  }

  public matchesForRom(romId: string): ContentMatch[] {
    return this.executor.findAll<ContentMatch>('collection-identification.matchesForRom', romId);
  }

  public definitionsForRom(romId: string): StoredDatGame[] {
    return this.definitions('matchedDefinitionsScope', romId);
  }

  public findDefinition(id: number): StoredDatGame | null {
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
  ): StoredDatGame[] {
    const sql = this.executor.queries.render('collection-identification.definitions', {
      scope: this.executor.queries.sql(`collection-identification.${scope}`)
    });
    const games = new Map<number, StoredDatGame>();
    const entries = new Map<number, { id: number; filename: string; fingerprints: Fingerprint[] }>();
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
    return [...games.values()];
  }

  private validateInspection(inspection: FileInspection): FileInspection {
    if (
      !Number.isSafeInteger(inspection.bytes) ||
      inspection.bytes < 0 ||
      (inspection.modifiedAt !== null && !Number.isFinite(inspection.modifiedAt)) ||
      !['inspected', 'unsupported', 'error'].includes(inspection.status) ||
      (inspection.status === 'inspected' &&
        (inspection.modifiedAt === null || !inspection.contents.length)) ||
      (inspection.status === 'error' && inspection.contents.length > 0)
    ) {
      throw new Error('Invalid physical file inspection.');
    }
    const paths = new Set<string | null>();
    const contents = inspection.contents.map((content) => {
      const entryPath = content.entryPath === null ? null : archiveEntryPath(content.entryPath);
      const fingerprints = normalizeFingerprints(content.fingerprints);
      if (
        !Number.isSafeInteger(content.bytes) ||
        content.bytes < 0 ||
        paths.has(entryPath) ||
        (entryPath === null && (inspection.contents.length !== 1 || content.bytes !== inspection.bytes)) ||
        (inspection.status === 'inspected' && !fingerprints.length)
      ) {
        throw new Error('Invalid or duplicate inspected content.');
      }
      paths.add(entryPath);
      return { entryPath, bytes: content.bytes, fingerprints };
    });
    return { ...inspection, contents };
  }
}
