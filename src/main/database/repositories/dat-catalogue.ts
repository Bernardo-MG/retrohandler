import type { DatCatalogueSummary } from '../../../domain/model/dat-catalogue';
import type { QueryExecutor } from '../../components/sqlite';
import { DatCatalogue, type DatCatalogueDefinition } from '../../../domain/model/dat-catalogue';
import type { DatCatalogueRepository } from '../../../domain/repositories/dat-catalogue';
import { refreshDatMatches } from './dat-matches';

export class SqliteDatCatalogueRepository implements DatCatalogueRepository {

  constructor(private readonly executor: QueryExecutor) {}

  // Public methods

  public assignSystem(id: number, systemId: string): boolean {
    return this.executor.transaction(() => {
      const current = this.executor.findOne<Pick<DatCatalogueSummary, 'id' | 'name' | 'systemId'>>(
        'identification.findDatIdentity',
        id
      );
      if (!current) {
        return false;
      }
      const catalogue = new DatCatalogue(id, current.name, systemId);
      if (current.systemId === catalogue.systemId) {
        return true;
      }
      if (this.executor.findOne('identification.findDatSet', current.name, catalogue.systemId)) {
        throw new Error('A DAT catalogue with this name already exists for the target system.');
      }
      this.executor.execute('identification.deleteDatMatches', id);
      this.executor.execute('identification.assignDatSystem', catalogue.systemId, id);
      refreshDatMatches(this.executor, 'matchDatScope', id);
      return true;
    });
  }

  public importDat(
    input: DatCatalogueDefinition,
    systemId: string,
    replaceExisting: boolean
  ): DatCatalogueSummary | null {
    const dat = DatCatalogue.normalize(input);
    const catalogue = new DatCatalogue(null, dat.name, systemId);
    return this.executor.transaction(() => {
      const previous = this.executor.findOne<{ id: number }>(
        'identification.findDatSet',
        dat.name,
        catalogue.systemId
      );
      if (previous && !replaceExisting) {
        return null;
      }
      const id = previous?.id ?? this.insert('insertDatSet', dat.name, catalogue.systemId);
      if (previous) {
        this.executor.execute('rom-validation.deleteForDat', id);
        this.executor.execute('identification.deleteDatGames', id);
      }
      const ids = new Map<string, number>();
      let entries = 0;
      for (const game of dat.games) {
        const gameId = this.insert('insertDatGame', id, game.name);
        ids.set(game.name, gameId);
        for (const entry of game.entries) {
          const entryId = this.insert('insertDatEntry', gameId, entry.filename);
          for (const { algorithm, hash } of entry.fingerprints) {
            this.executor.execute('identification.insertDatFingerprint', entryId, algorithm, hash);
          }
          entries++;
        }
      }
      for (const game of dat.games) {
        if (game.parent !== null) {
          this.executor.execute('identification.updateDatParent', ids.get(game.parent), ids.get(game.name));
        }
      }
      refreshDatMatches(this.executor, 'matchDatScope', id);
      return { id, name: dat.name, systemId: catalogue.systemId, games: dat.games.length, entries };
    });
  }

  public listDats(): DatCatalogueSummary[] {
    return this.executor.findAll<DatCatalogueSummary>('identification.listDats');
  }

  public removeDat(id: number): boolean {
    return this.executor.transaction(() => this.executor.execute('identification.removeDat', id) > 0);
  }

  // Private methods

  private insert(name: string, ...params: unknown[]): number {
    return this.executor.findRequired<{ id: number }>(`identification.${name}`, ...params).id;
  }

}
